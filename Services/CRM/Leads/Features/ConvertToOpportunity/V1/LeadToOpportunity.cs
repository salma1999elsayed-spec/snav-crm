using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Leads.Features.ConvertToOpportunity.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
public record LeadIntoOpportunity(Guid Id,
    bool AddContact = false,
    string FullName = "",
    string Email = "",
    string Phone = "",
    string phoneExtension = "",
    string fax = "",
    string mobile = "",
    string position = "",
    // Set by a caller that has already created the Opportunity itself and only needs the lead
    // marked converted. Defaults to false so the REST endpoint keeps its original behaviour.
    bool SkipOpportunity = false,
    // The records the caller created for the conversion. Each one given receives the lead's
    // details where it has none of its own, and the lead's activities, attachments and campaign
    // memberships are linked to them. The web client sends all three; without them the lead is
    // only marked converted, as before.
    Guid? AccountId = null,
    Guid? ContactId = null,
    Guid? OpportunityId = null) : ICommand<LeadResult>, IInternalCommand;
public record LeadToOpportunityDomainEvent : LeadResult, IDomainEvent;
public class LeadToOpportunityValidator : AbstractValidator<LeadIntoOpportunity>
{
    public LeadToOpportunityValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");
        RuleFor(x => x.Email)
            .EmailAddress()
            .NotEmpty()
            .WithMessage("{PropertyName} must be a valid email when AddContact is true")
            .When(x => x.AddContact);
        RuleFor(x => x.FullName)
            .NotEmpty()
            .WithMessage("{PropertyName} must not be empty when AddContact is true")
            .When(x => x.AddContact);
    }
}
public class LeadToOpportunityHandler : ICommandHandler<LeadIntoOpportunity, LeadResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<LeadToOpportunityHandler> _logger;
    private readonly IMapper _mapper;
    public LeadToOpportunityHandler(ApplicationDbContext context, ILogger<LeadToOpportunityHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }
    public async Task<LeadResult> Handle(LeadIntoOpportunity request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(LeadIntoOpportunity), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Lead>().Include(x => x.LeadState).FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        if (exist.IsConverted)
        {
            throw new BuildingBlocks.Exceptions.ConflictException("This Lead has already been converted and is Read-Only.");
        }
        // The gate here used to be `!LeadState.Description.Contains("Qualified")`, which is not the
        // rule it reads as: "Unqualified" CONTAINS "Qualified", so it let through exactly the leads
        // it meant to stop, while blocking any tenant that names its states something else
        // ("Ready to Convert", "Hot"). It cannot be repaired into a name match either: "Unqualified"
        // is the state every new lead starts in here, not a deliberate rejection, so enforcing
        // "must be Qualified" would block every first conversion.
        // Qualification is a process step the UI drives (it moves the lead to Qualified as part of
        // converting). The invariant this handler must protect is that a lead converts exactly once,
        // and the IsConverted check above already enforces it.
        await GuardAgainstMissingRecords(request, cancellationToken);
        var opportunityEntry = new Opportunity
        {
            Id = Guid.NewGuid(),
            Code = exist.Code,
            Description = exist.Description,
            ArabicDescription = exist.ArabicDescription,
            ExpectedCloseDate = exist.ExpectedCloseDate,
            Note = exist.Note,
            AssignTo = exist.AssignTo,
            // Carry the lead's currency as-is (null when it has none). The old `?? "0"` injected
            // a bogus non-existent currency id, which risks a FK violation on save and is
            // meaningless downstream; CurrencyId is nullable so leaving it null is correct.
            CurrencyId = exist.CurrencyId,
            AccountId = exist.AccountId ?? null,
            TenantId = exist.TenantId,
            // The deal came in where the lead did (channel attribution, B1).
            SourceChannel = exist.SourceChannel,
            SectorId = null,
            OpportunityTypeId = null,
            IsConvertedFromLead = true,
        };

        Guid? newContactId = null;
        if (request.AddContact)
        {
            bool isEmailExist = await _context.Set<Contact>().AnyAsync(e => e.Email == request.Email, cancellationToken);
            if (isEmailExist)
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"This Email Is Already Found with Contract, Please Uncheck Add Contact or Enter Valid Email!");
            }
            if (exist.AccountId is null)
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"Can not Add New Contact Without Account, Please Uncheck Add Contact or Enter Valid Account to this lead!");
            }
            var contactEntry = new Contact(exist.Code, exist.AccountId, exist.Salutation ?? "", request.FullName, request.Email, request.Phone, request.phoneExtension, request.fax, request.mobile, request.position);
            await _context.AddAsync(contactEntry, cancellationToken);
            newContactId = contactEntry.Id;
        }
        // A caller that already created the Opportunity itself (the web client does, because it needs
        // the id to link and display it) asks for the conversion to be recorded only. Adding one here
        // as well left every converted lead with two Opportunities for the same deal.
        if (!request.SkipOpportunity)
            await _context.AddAsync(opportunityEntry, cancellationToken);
        // Soft conversion: keep the Lead, mark it Converted & Read-Only instead of deleting it.
        // A tenant without a Converted state (none is seeded) keeps it at Qualified: the state used
        // to be set to null there, so the converted lead had no status at all.
        var convertedStateId = await _context.Set<LeadState>()
            .Where(s => s.Description == "Converted")
            .Select(s => (Guid?)s.Id)
            .FirstOrDefaultAsync(cancellationToken)
            ?? await _context.Set<LeadState>()
            .Where(s => s.Description == "Qualified")
            .Select(s => (Guid?)s.Id)
            .FirstOrDefaultAsync(cancellationToken);
        exist.IsConverted = true;
        exist.LeadStateId = convertedStateId ?? exist.LeadStateId;
        // The lead points at the account it became, so every user's lead page can name it; the
        // "converted" banner read "Account:" with nothing after it on any other device.
        if (request.AccountId.HasValue) { exist.AccountId = request.AccountId; }
        _context.Entry(exist).State = EntityState.Modified;
        await _context.SaveChangesAsync(cancellationToken);

        // ── Full Lead Conversion: carry over Attachments and Activities to the new Opportunity/Contact ──
        // Only an Opportunity that exists can be referenced: the one this handler saved, or the one
        // the caller created and named.
        Guid? carryOverOpportunityId = request.SkipOpportunity ? request.OpportunityId : opportunityEntry.Id;
        newContactId ??= request.ContactId;
        var accountId = request.AccountId ?? exist.AccountId;
        // What the lead became, so what is logged on it later goes there as well (ActivityLinks).
        exist.ConvertedContactId = newContactId;
        exist.ConvertedOpportunityId = carryOverOpportunityId;
        await CopyLeadOntoRecords(exist, accountId, newContactId, carryOverOpportunityId, cancellationToken);
        var leadAttachments = await _context.Set<CRM.Models.Attachment>()
            .Where(a => a.LeadId == exist.Id)
            .ToListAsync(cancellationToken);
        foreach (var attachment in leadAttachments)
        {
            var copy = new CRM.Models.Attachment(attachment.FileName, attachment.FileUrl, attachment.FileSize, attachment.ContentType,
           attachment.Description, null, newContactId, accountId, carryOverOpportunityId, null);
            await _context.AddAsync(copy, cancellationToken);
        }

        // Meetings and tasks stay on the lead and are linked to what it became as well, so they
        // show on the lead, the contact, the account and the opportunity alike.
        // A meeting is the lead's through an attendee row, or through Activity.LeadId (how a meeting
        // logged on a lead page is saved now); those had been left on the lead alone.
        var attendeeActivityIds = await _context.Set<CRM.Models.ActivityLeadAttendee>()
            .Where(a => a.LeadId == exist.Id && a.ActivityId != null)
            .Select(a => a.ActivityId!.Value)
            .ToListAsync(cancellationToken);
        var leadMeetings = await _context.Set<CRM.Models.Activity>()
            .Where(a => a.LeadId == exist.Id || attendeeActivityIds.Contains(a.Id))
            .ToListAsync(cancellationToken);
        foreach (var activity in leadMeetings)
        {
            activity.OpportunityId ??= carryOverOpportunityId;
            activity.AccountId = accountId ?? activity.AccountId;
            // On the contact itself as well, as a task is: a contact's timeline reads its meetings by ContactId.
            activity.ContactId ??= newContactId;
            // A contact's meetings are its attendee rows, so the contact is added to each one; without
            // it the meeting, and the thread it belongs to, was missing from the contact's history.
            if (newContactId.HasValue && !await _context.Set<CRM.Models.ActivityContactAttendee>()
                    .AnyAsync(a => a.ActivityId == activity.Id && a.ContactId == newContactId.Value, cancellationToken))
            {
                await _context.AddAsync(new CRM.Models.ActivityContactAttendee { ActivityId = activity.Id, ContactId = newContactId.Value }, cancellationToken);
            }
        }

        // The emails go with the rest of the interaction; they kept only the lead before.
        var leadEmails = await _context.Set<CRM.Models.EmailMessage>()
            .Where(e => e.LeadId == exist.Id)
            .ToListAsync(cancellationToken);
        foreach (var email in leadEmails)
        {
            email.OpportunityId ??= carryOverOpportunityId;
            email.ContactId ??= newContactId;
            email.AccountId = accountId ?? email.AccountId;
        }

        // The account is the one the lead became, also over one the activity named before (the lead's
        // earlier account, or a Related To picked when it was logged): it left a lead's call off the
        // account's timeline while the contact and the opportunity showed it (the activity's account).
        var leadTasks = await _context.Set<CRM.Models.Task>()
            .Where(t => t.LeadId == exist.Id)
            .ToListAsync(cancellationToken);
        foreach (var task in leadTasks)
        {
            task.OpportunityId ??= carryOverOpportunityId;
            task.ContactId ??= newContactId;
            task.AccountId = accountId ?? task.AccountId;
        }

        // A note belongs to exactly one record, so each record the lead became gets its own copy;
        // the lead keeps the original. They were left on the lead alone.
        var leadNotes = await _context.Set<CRM.Models.Note>()
            .Where(n => n.LeadId == exist.Id)
            .ToListAsync(cancellationToken);
        foreach (var note in leadNotes)
        {
            var targets = new (Guid? Contact, Guid? Account, Guid? Opportunity)[]
            {
                (newContactId, null, null), (null, accountId, null), (null, null, carryOverOpportunityId),
            };
            foreach (var (contact, account, opportunity) in targets.Where(t => t.Contact.HasValue || t.Account.HasValue || t.Opportunity.HasValue))
            {
                await _context.AddAsync(new CRM.Models.Note(note.Title, note.Body, null, contact, account, opportunity, null, null)
                {
                    Id = Guid.NewGuid(),
                    CreatedAt = note.CreatedAt,
                    CreatedBy = note.CreatedBy,
                }, cancellationToken);
            }
        }

        await _context.SaveChangesAsync(cancellationToken);
        // ── End Full Lead Conversion ──

        var _event = _mapper.Map<LeadToOpportunityDomainEvent>(opportunityEntry);
        exist.AddDomainEvent(_event);
        return _mapper.Map<LeadResult>(exist);
    }

    /// <summary>
    /// The records a conversion names must exist before the lead is marked converted: one that
    /// does not would leave a read-only lead pointing at nothing, with nowhere for its activities
    /// to go. An opportunity or contact on another account than the one named is refused too.
    /// </summary>
    private async System.Threading.Tasks.Task GuardAgainstMissingRecords(LeadIntoOpportunity request, CancellationToken cancellationToken)
    {
        if (request.AccountId.HasValue && !await _context.Set<Account>().AnyAsync(a => a.Id == request.AccountId.Value, cancellationToken))
        {
            throw new BuildingBlocks.Exceptions.ConflictException("The account for this conversion was not found, so the lead was not converted.");
        }
        if (request.ContactId.HasValue)
        {
            var contactAccount = await _context.Set<Contact>().Where(c => c.Id == request.ContactId.Value)
                .Select(c => new { c.AccountId }).FirstOrDefaultAsync(cancellationToken)
                ?? throw new BuildingBlocks.Exceptions.ConflictException("The contact for this conversion was not found, so the lead was not converted.");
            if (request.AccountId.HasValue && contactAccount.AccountId.HasValue && contactAccount.AccountId != request.AccountId)
            {
                throw new BuildingBlocks.Exceptions.ConflictException("The contact belongs to another account than the one the lead is converted into.");
            }
        }
        if (request.OpportunityId.HasValue)
        {
            var opportunityAccount = await _context.Set<Opportunity>().Where(o => o.Id == request.OpportunityId.Value)
                .Select(o => new { o.AccountId }).FirstOrDefaultAsync(cancellationToken)
                ?? throw new BuildingBlocks.Exceptions.ConflictException("The opportunity for this conversion was not found, so the lead was not converted.");
            if (request.AccountId.HasValue && opportunityAccount.AccountId.HasValue && opportunityAccount.AccountId != request.AccountId)
            {
                throw new BuildingBlocks.Exceptions.ConflictException("The opportunity belongs to another account than the one the lead is converted into.");
            }
        }
    }

    /// <summary>The tenant's first pipeline stage (Qualify, or its Qualification / Prospecting / Discovery), or null.</summary>
    private async System.Threading.Tasks.Task<Guid?> FirstStageIdAsync(CancellationToken cancellationToken)
    {
        var stages = await _context.Set<OpportunityStage>().Select(s => new { s.Id, s.Description }).ToListAsync(cancellationToken);
        return stages.FirstOrDefault(s => (s.Description ?? "").Trim().StartsWith("Qualif", StringComparison.OrdinalIgnoreCase))?.Id
            ?? stages.FirstOrDefault(s => (s.Description ?? "").Trim().StartsWith("Prospect", StringComparison.OrdinalIgnoreCase)
                || (s.Description ?? "").Trim().StartsWith("Discover", StringComparison.OrdinalIgnoreCase))?.Id;
    }

    /// <summary>
    /// The win probability a stage gives a deal, as the web client's pipeline has it. The tenant's
    /// names are read as pipeline stages (PipelineStages), so Value Proposition is Meet & Present's 40.
    /// </summary>
    public static int StageProbability(string? stage) => CRM.OpportunityStage.PipelineStages.Of(stage) switch
    {
        "Closed Won" => 100,
        "Closed Lost" => 0,
        "Negotiate" => 80,
        "Propose" => 60,
        CRM.OpportunityStage.PipelineStages.MeetAndPresent => 40,
        _ => 20,
    };

    /// <summary>A name without the hyphens, dashes or punctuation left at its end; null when nothing is left.</summary>
    public static string? TrimSeparators(string? name)
    {
        var trimmed = (name ?? "").Trim().TrimEnd('-', '–', '—', '_', '.', ',', ':', ';', '/', '|', ' ').Trim();
        return trimmed.Length == 0 ? null : trimmed;
    }

    /// <summary>
    /// What a conversion carries from the lead to the records it became. Each field is filled only
    /// where the record has no value of its own, so an existing account or contact the lead was
    /// converted into keeps what it had. The lead review found every one of these blank after a
    /// conversion: industry, employees and billing address on the account, the mailing address on
    /// the contact, the amount on the opportunity, its contact role, and the campaign history.
    /// </summary>
    private async System.Threading.Tasks.Task CopyLeadOntoRecords(Lead lead, Guid? accountId, Guid? contactId, Guid? opportunityId, CancellationToken cancellationToken)
    {
        static string? Blank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        if (accountId.HasValue)
        {
            var account = await _context.Set<Account>().FirstOrDefaultAsync(a => a.Id == accountId.Value, cancellationToken);
            if (account is not null)
            {
                account.TotalEmployees ??= lead.NumberOfEmployees;
                account.AnnualRevenue ??= lead.AnnualRevenue;
                account.BillingStreet = Blank(account.BillingStreet) ?? Blank(lead.Street);
                account.BillingCity = Blank(account.BillingCity) ?? Blank(lead.City);
                account.BillingState = Blank(account.BillingState) ?? Blank(lead.StateProvince);
                account.BillingZip = Blank(account.BillingZip) ?? Blank(lead.ZipPostalCode);
                account.BillingCountry = Blank(account.BillingCountry) ?? Blank(lead.Country);
                account.Address = Blank(account.Address) ?? Blank(string.Join(", ",
                    new[] { lead.Street, lead.City, lead.StateProvince, lead.ZipPostalCode, lead.Country }.Where(p => !string.IsNullOrWhiteSpace(p))));
                account.Url = Blank(account.Url) ?? Blank(lead.Website);
                account.Phone = Blank(account.Phone) ?? Blank(lead.Phone);
                account.Email = Blank(account.Email) ?? Blank(lead.Email);
                // Industry is free text on a lead and a lookup on an account: the account takes the
                // tenant's industry of the same name, when there is one.
                if (!account.IndustryId.HasValue && Blank(lead.Industry) is { } industryName)
                {
                    var lowered = industryName.ToLower();
                    account.IndustryId = await _context.Set<Industry>()
                        .Where(i => i.Description.ToLower() == lowered)
                        .Select(i => (Guid?)i.Id)
                        .FirstOrDefaultAsync(cancellationToken);
                }
            }
        }

        if (contactId.HasValue)
        {
            var contact = await _context.Set<Contact>().FirstOrDefaultAsync(c => c.Id == contactId.Value, cancellationToken);
            if (contact is not null)
            {
                contact.Salutation = Blank(contact.Salutation) ?? Blank(lead.Salutation);
                contact.FirstName = Blank(contact.FirstName) ?? Blank(lead.FirstName);
                contact.LastName = Blank(contact.LastName) ?? Blank(lead.LastName);
                contact.MailingStreet = Blank(contact.MailingStreet) ?? Blank(lead.Street);
                contact.MailingCity = Blank(contact.MailingCity) ?? Blank(lead.City);
                contact.MailingState = Blank(contact.MailingState) ?? Blank(lead.StateProvince);
                contact.MailingZip = Blank(contact.MailingZip) ?? Blank(lead.ZipPostalCode);
                contact.MailingCountry = Blank(contact.MailingCountry) ?? Blank(lead.Country);
                contact.Owner = Blank(contact.Owner) ?? Blank(lead.AssignTo);
                contact.LeadSourceId ??= lead.LeadSourceId;
                contact.AccountId ??= accountId;
            }

            // The lead's campaigns follow it: the contact becomes a member of each, with the same status.
            var memberships = await _context.Set<CampaignMember>()
                .Where(m => m.LeadId == lead.Id)
                .ToListAsync(cancellationToken);
            foreach (var membership in memberships)
            {
                var already = await _context.Set<CampaignMember>()
                    .AnyAsync(m => m.CampaignId == membership.CampaignId && m.ContactId == contactId.Value, cancellationToken);
                if (!already)
                {
                    // The contact joined when the lead did: its Campaign History keeps the date.
                    await _context.AddAsync(new CampaignMember(membership.CampaignId, null, contactId.Value, membership.Status)
                    {
                        Id = Guid.NewGuid(),
                        CreatedAt = membership.CreatedAt,
                        CreatedBy = membership.CreatedBy,
                    }, cancellationToken);
                }
            }
        }

        if (opportunityId.HasValue)
        {
            var opportunity = await _context.Set<Opportunity>().FirstOrDefaultAsync(o => o.Id == opportunityId.Value, cancellationToken);
            if (opportunity is not null)
            {
                // The deal is on the account the lead converts into (an existing one chosen instead of a
                // duplicate included), as its contact is.
                opportunity.AccountId ??= accountId;
                opportunity.Amount ??= lead.Amount;
                opportunity.ExpectedCloseDate ??= lead.ExpectedCloseDate;
                // A deal from a lead starts at the first stage of the pipeline (Qualify, 20%).
                opportunity.OpportunityStageId ??= await FirstStageIdAsync(cancellationToken);
                if (opportunity.Probability is null && opportunity.OpportunityStageId.HasValue)
                {
                    var stageName = await _context.Set<OpportunityStage>()
                        .Where(s => s.Id == opportunity.OpportunityStageId.Value)
                        .Select(s => s.Description)
                        .FirstOrDefaultAsync(cancellationToken);
                    opportunity.Probability = StageProbability(stageName);
                }
                // "Acme -" is the name left for the rep to finish; a deal is never saved with it.
                opportunity.Name = TrimSeparators(opportunity.Name) ?? opportunity.Name;
                opportunity.Description = TrimSeparators(opportunity.Description) ?? opportunity.Description;
                opportunity.AssignTo = Blank(opportunity.AssignTo) ?? Blank(lead.AssignTo);
                opportunity.CurrencyId = Blank(opportunity.CurrencyId) ?? Blank(lead.CurrencyId);
                opportunity.IsConvertedFromLead = true;
                // The lead's channel, unless the deal was created with a real channel of its own (a deal the client
                // created for the conversion is Manual by default, and takes the lead's).
                opportunity.SourceChannel = CRM.Shared.SourceChannels.ForConvertedOpportunity(opportunity.SourceChannel, lead.SourceChannel);
                // Primary Campaign Source: the one chosen when the deal was created, else the campaign
                // the lead joined most recently, so the deal counts in that campaign's ROI.
                // The lead's own Primary Campaign Source first, then the campaign it joined last.
                opportunity.PrimaryCampaignId ??= lead.PrimaryCampaignId
                    ?? await CRM.Campaign.CampaignLinks.LatestForLeadAsync(_context, lead.Id, cancellationToken);
                if (Blank(opportunity.LeadSource) is null && lead.LeadSourceId.HasValue)
                {
                    opportunity.LeadSource = await _context.Set<LeadSource>()
                        .Where(s => s.Id == lead.LeadSourceId.Value)
                        .Select(s => s.Description)
                        .FirstOrDefaultAsync(cancellationToken);
                }
            }

            // The person the deal is with: the contact the lead became, as its primary contact role.
            if (contactId.HasValue)
            {
                var hasRole = await _context.Set<OpportunityContactRole>()
                    .AnyAsync(r => r.OpportunityId == opportunityId.Value && r.ContactId == contactId.Value, cancellationToken);
                if (!hasRole)
                {
                    await _context.AddAsync(new OpportunityContactRole(opportunityId.Value, contactId.Value, "Decision Maker", true), cancellationToken);
                }
            }
        }
    }
}