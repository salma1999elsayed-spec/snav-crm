using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;

namespace CRM.Leads.Features.UpdatingLead.V1;
using CRM.Models;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;

public record UpdateLead(
    Guid Id,
    string FirstName,
    string LastName,
    string Company,
    string? Salutation,
    string? Title,
    string? Website,
    string? Code,
    string? Description,
    string? ArabicDescription,
    decimal? Amount,
    DateTime? ExpectedCloseDate,
    string? Note,
    string? Phone,
    string? Email,
    string? Street,
    string? City,
    string? StateProvince,
    string? Country,
    string? ZipPostalCode,
    string? Industry,
    int? NumberOfEmployees,
    decimal? AnnualRevenue,
    bool EmailOptOut,
    Guid? LeadSourceId,
    string? CurrencyId,
    Guid? AccountId,
    Guid? LeadTypeId,
    string? AssignTo,
    Guid? LeadStateId = null,
    // The Primary Campaign Source: null keeps the stored one, ClearPrimaryCampaign removes it.
    Guid? PrimaryCampaignId = null,
    bool ClearPrimaryCampaign = false,
    // Text fields to empty. A blank one is "not sent" (proto3 cannot say otherwise), so a cleared
    // street, city, state, postal code or country used to come back on the next read.
    IReadOnlyCollection<string>? ClearedFields = null,
    // The channel the lead came in on (CRM.Shared.SourceChannels, any case). Not sent keeps the stored one.
    string? SourceChannel = null
) : ICommand<LeadResult>, IInternalCommand;

//public record LeadUpdatedDomainEvent(
//    string Id,
//    string? Code,
//    string? Description,
//    string? ArabicDescription,
//    decimal? Amount,
//    DateTime? ExpectedCloseDate,
//    string? Note,
//    string? LeadSourceId,
//    string? LeadStateId,
//    string? CurrencyId,
//    string? AccountId,
//    string? LeadTypeId,
//    string? AssignTo
//) : ICommand<LeadResult>, IInternalCommand;

public record LeadUpdatedDomainEvent : LeadResult, IDomainEvent;

public class UpdateLeadValidator : AbstractValidator<UpdateLead>
{
    public UpdateLeadValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");
        RuleFor(x => x.FirstName).NotEmpty().WithMessage("First Name is required");
        RuleFor(x => x.LastName).NotEmpty().WithMessage("Last Name is required");
        RuleFor(x => x.Company).NotEmpty().WithMessage("Company is required");
        LeadAddressRules.Apply(this, x => x.Street, x => x.City, x => x.StateProvince, x => x.ZipPostalCode, x => x.Country);
        RuleFor(x => x.SourceChannel).Must(CRM.Shared.SourceChannels.IsValidOrEmpty).WithMessage(CRM.Shared.SourceChannels.ValidationMessage);
    }
}

public class UpdateLeadHandler : ICommandHandler<UpdateLead, LeadResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateLeadHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ILeadValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateLeadHandler(ApplicationDbContext context, ILogger<UpdateLeadHandler> logger, IMapper mapper, ILeadValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<LeadResult> Handle(UpdateLead request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateLead), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<Lead>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        if (exist.IsConverted)
        {
            throw new BuildingBlocks.Exceptions.ConflictException("This Lead has already been converted and is Read-Only.");
        }

        await GuardAgainstDuplicateContactDetails(request, exist, cancellationToken);

        await _validations.UpdateValidation(request, cancellationToken);

        var actualLeadStateId = (request.LeadStateId.HasValue && request.LeadStateId.Value != Guid.Empty)
            ? request.LeadStateId.Value
            : exist.LeadStateId;

        // An update replaces the whole record, so a field the request does not carry arrives as
        // the empty string — proto3 cannot tell "not sent" from "sent blank" for a plain string.
        // Assigning that straight over the stored value erased the lead's own details on every
        // edit: the deployed gateway drops these fields from the read DTO, so a client cannot
        // send back what it was never given, however carefully it merges. Keep is what Salutation
        // and Title already did with `?? exist`, applied to the rest of them.
        // Trade-off, deliberate: one of these fields can no longer be cleared by blanking it.
        // Losing that is worth not destroying the record on an unrelated edit, and it stops
        // mattering once the gateway returns these fields again.
        var cleared = new HashSet<string>(request.ClearedFields ?? Array.Empty<string>(), StringComparer.OrdinalIgnoreCase);
        // A value replaces the stored one; a blank keeps it, unless the field was asked to be emptied.
        string? Keep(string? incoming, string? stored, [System.Runtime.CompilerServices.CallerArgumentExpression(nameof(incoming))] string field = "")
        {
            if (!string.IsNullOrWhiteSpace(incoming)) { return incoming; }
            var name = field[(field.LastIndexOf('.') + 1)..];
            return LeadClearableFields.Names.Contains(name) && cleared.Contains(name) ? null : stored;
        }

        var entry = exist with
        {
            FirstName = Keep(request.FirstName, exist.FirstName),
            LastName = Keep(request.LastName, exist.LastName),
            Company = Keep(request.Company, exist.Company),
            Salutation = Keep(request.Salutation, exist.Salutation),
            Title = Keep(request.Title, exist.Title),
            Website = Keep(request.Website, exist.Website),
            AccountId = request.AccountId,
            Amount = request.Amount,
            ArabicDescription = request.ArabicDescription,
            AssignTo = request.AssignTo,
            Code = request.Code,
            CurrencyId = request.CurrencyId,
            Description = request.Description,
            LeadSourceId = request.LeadSourceId,
            LeadStateId = actualLeadStateId,
            // Not sent keeps the stored date: the gRPC update used to pass "now" here, so every edit
            // moved the lead's Expected Close Date to the day it was edited.
            ExpectedCloseDate = request.ExpectedCloseDate ?? exist.ExpectedCloseDate,
            PrimaryCampaignId = request.ClearPrimaryCampaign ? null
                : request.PrimaryCampaignId.HasValue
                    ? await CRM.Campaign.CampaignLinks.ExistingOrNullAsync(_context, request.PrimaryCampaignId, cancellationToken) ?? exist.PrimaryCampaignId
                    : exist.PrimaryCampaignId,
            LeadTypeId = request.LeadTypeId,
            Note = request.Note,
            Phone = Keep(request.Phone, exist.Phone),
            Email = Keep(request.Email, exist.Email),
            Street = Keep(request.Street, exist.Street),
            City = Keep(request.City, exist.City),
            StateProvince = Keep(request.StateProvince, exist.StateProvince),
            Country = Keep(request.Country, exist.Country),
            ZipPostalCode = Keep(request.ZipPostalCode, exist.ZipPostalCode),
            Industry = Keep(request.Industry, exist.Industry),
            NumberOfEmployees = request.NumberOfEmployees ?? exist.NumberOfEmployees,
            AnnualRevenue = request.AnnualRevenue ?? exist.AnnualRevenue,
            EmailOptOut = request.EmailOptOut,
            SourceChannel = CRM.Shared.SourceChannels.NormalizeOrThrow(request.SourceChannel) ?? exist.SourceChannel,
        };

        var user = _userProvider.GetCurrentUserId();
        // A new owner takes the lead's open tasks and calls with it, and the change is recorded.
        await CRM.RecordHistory.OwnerChange.ApplyAsync(_context, CRM.RecordHistory.HistoryEntities.Lead, exist.Id,
            exist.AssignTo, request.AssignTo, user, cancellationToken);
        entry = entry with { LastModified = DateTime.UtcNow, LastModifiedBy = user ?? exist.LastModifiedBy };

        _context.Entry(exist).CurrentValues.SetValues(entry);
        await _context.SaveChangesAsync(cancellationToken);

        if (exist.LeadStateId.HasValue)
        {
            await _context.Entry(exist).Reference(l => l.LeadState).LoadAsync(cancellationToken);
        }

        var _event = _mapper.Map<LeadUpdatedDomainEvent>(exist);
        exist.AddDomainEvent(_event);
        return _mapper.Map<LeadResult>(exist);
    }

    /// <summary>
    /// Refuses an edit that would move this lead onto an email or phone another lead already holds.
    /// The counterpart of the check in CreateLead, which closed the same hole on the way in.
    ///
    /// Only a value that actually changes is checked, and that is the deliberate choice between the
    /// two available readings: refusing on every save would make a lead that is already a duplicate
    /// permanently uneditable, including by the person trying to correct it. Duplicates that predate
    /// the guard therefore stay as they are until someone touches the email or the phone.
    ///
    /// Blank means "not sent" here, exactly as Keep() reads it above, because proto3 cannot tell an
    /// omitted string from an empty one — so a blank arrival is not a change and nothing is checked.
    /// This is also why the guard is quiet on edits from the current screen: the deployed gateway
    /// drops these fields from the read DTO, so the browser usually has nothing to send back. It
    /// fires when someone types a new email or phone, which is the case that matters.
    ///
    /// The candidate set excludes this lead's own row. Without that, every save would collide with
    /// itself.
    ///
    /// Normalisation is held identical to CreateLead on purpose — email trimmed and lowercased,
    /// phone compared with spaces removed. If one side is ever relaxed the other has to move with
    /// it, or a value refused on create would be accepted on edit.
    /// </summary>
    private async System.Threading.Tasks.Task GuardAgainstDuplicateContactDetails(UpdateLead request, Lead exist, CancellationToken cancellationToken)
    {
        var email = request.Email?.Trim();
        var phone = request.Phone?.Trim();

        var emailChanged = !string.IsNullOrWhiteSpace(email)
            && !string.Equals(email, exist.Email?.Trim(), StringComparison.OrdinalIgnoreCase);
        var phoneChanged = !string.IsNullOrWhiteSpace(phone)
            && phone!.Replace(" ", string.Empty) != exist.Phone?.Replace(" ", string.Empty);

        if (!emailChanged && !phoneChanged)
        {
            return;
        }

        // The tenant query filter limits this to the caller's tenant: duplicates are per tenant.
        var otherLeads = _context.Set<Lead>()
            .AsNoTracking()
            .Where(l => l.Id != request.Id);

        if (emailChanged)
        {
            var normalisedEmail = email!.ToLower();
            var emailTaken = await otherLeads
                .AnyAsync(l => l.Email != null && l.Email.Trim().ToLower() == normalisedEmail, cancellationToken);
            if (emailTaken)
            {
                throw new Exceptions.LeadAlreadyExistsException($"Another lead already has the email \"{email}\".");
            }
        }

        if (phoneChanged)
        {
            var normalisedPhone = phone!.Replace(" ", string.Empty);
            var phoneTaken = await otherLeads
                .AnyAsync(l => l.Phone != null && l.Phone.Replace(" ", string.Empty) == normalisedPhone, cancellationToken);
            if (phoneTaken)
            {
                throw new Exceptions.LeadAlreadyExistsException($"Another lead already has the phone number \"{phone}\".");
            }
        }
    }
}