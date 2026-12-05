using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using FluentValidation;
using CRM.Data;
namespace CRM.Leads.Features.CreatingLead.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
using static System.Runtime.InteropServices.JavaScript.JSType;
public record CreateLead(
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
    // The Primary Campaign Source; an id no campaign has is dropped (CampaignLinks.ExistingOrNullAsync).
    Guid? PrimaryCampaignId = null,
    // The channel the lead came in on (CRM.Shared.SourceChannels, any case; normalized). Not given: Manual.
    // Conversations (create-lead) and web-to-lead set their own.
    string? SourceChannel = null
) : ICommand<LeadResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();

    /// <summary>
    /// The lead's owner, set by server code only (web-to-lead: the API key's owner); never bound from a request body.
    /// Null: the creator, as for every new record.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public string? OwnerId { get; init; }
}
public record LeadCreatedDomainEvent : LeadResult, IDomainEvent;
public class CreateLeadValidator : AbstractValidator<CreateLead>
{
    public CreateLeadValidator()
    {
        RuleFor(x => x.FirstName).NotEmpty().WithMessage("First Name is required");
        RuleFor(x => x.LastName).NotEmpty().WithMessage("Last Name is required");
        RuleFor(x => x.Company).NotEmpty().WithMessage("Company is required");
        LeadAddressRules.Apply(this, x => x.Street, x => x.City, x => x.StateProvince, x => x.ZipPostalCode, x => x.Country);
        RuleFor(x => x.SourceChannel).Must(CRM.Shared.SourceChannels.IsValidOrEmpty).WithMessage(CRM.Shared.SourceChannels.ValidationMessage);
    }
}
public class CreateLeadHandler : ICommandHandler<CreateLead, LeadResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateLeadHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ILeadValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly CRM.Workflows.WorkflowEventQueue _workflows;
    public CreateLeadHandler(ApplicationDbContext context, ILogger<CreateLeadHandler> logger, IMapper mapper, ILeadValidations validations, ICurrentTenantAndUserProvider userProvider,
        CRM.Workflows.WorkflowEventQueue workflows)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _workflows = workflows;
    }
    public async Task<LeadResult> Handle(CreateLead request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateLead), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Lead>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.LeadAlreadyExistsException();
        }

        await GuardAgainstDuplicateContactDetails(request, cancellationToken);

        await _validations.AddValidation(request, cancellationToken);
        var leadStateId = (request.LeadStateId.HasValue && request.LeadStateId.Value != Guid.Empty)
            ? request.LeadStateId.Value
            : (_context.Set<CRM.Models.LeadState>().FirstOrDefault(x => x.Description == "New")?.Id
                ?? _context.Set<CRM.Models.LeadState>().FirstOrDefault(x => x.Description == "New State")?.Id
                ?? _context.Set<CRM.Models.LeadState>().Select(x => (Guid?)x.Id).FirstOrDefault());

        var actualAccountId = (request.AccountId == Guid.Empty) ? null : request.AccountId;
        var actualLeadSourceId = (request.LeadSourceId == Guid.Empty) ? null : request.LeadSourceId;
        var actualLeadTypeId = (request.LeadTypeId == Guid.Empty) ? null : request.LeadTypeId;
        // Checked here too: not every caller runs the validator (gRPC).
        var sourceChannel = CRM.Shared.SourceChannels.NormalizeOrThrow(request.SourceChannel) ?? CRM.Shared.SourceChannels.Manual;

        var data = new Lead(
            request.FirstName, request.LastName, request.Company, request.Salutation, request.Title, request.Website,
            request.Code, request.Description, request.ArabicDescription, request.Amount, request.ExpectedCloseDate, request.Note,
            request.Phone, request.Email,
            request.Street, request.City, request.StateProvince, request.Country, request.ZipPostalCode,
            request.Industry, request.NumberOfEmployees, request.AnnualRevenue, request.EmailOptOut,
            actualLeadSourceId, leadStateId, request.CurrencyId, actualAccountId, actualLeadTypeId, request.AssignTo)
        {
            Id = request.Id,
            SourceChannel = sourceChannel,
            PrimaryCampaignId = await CRM.Campaign.CampaignLinks.ExistingOrNullAsync(_context, request.PrimaryCampaignId, cancellationToken),
            OwnerId = request.OwnerId,
        };

        var currentTenantId = _userProvider.GetCurrentTenantId();
        if (!string.IsNullOrEmpty(currentTenantId))
        {
            data.TenantId = currentTenantId;
        }
        var currentUserId = _userProvider.GetCurrentUserId() ?? "0";
        data.CreatedBy = currentUserId;
        data.LastModifiedBy = currentUserId;
        // ── Assignment Rules — auto-route to a Queue based on matching criteria ──
        var activeRules = await _context.Set<CRM.Models.AssignmentRule>()
            .Where(r => r.EntityType == "Lead" && r.IsActive)
            .OrderBy(r => r.Priority)
            .ToListAsync(cancellationToken);
        foreach (var rule in activeRules)
        {
            var fieldValue = rule.FieldName switch
            {
                "Industry" => data.Industry,
                "Country" => data.Country,
                "City" => data.City,
                _ => null
            };
            if (fieldValue is not null && fieldValue.Equals(rule.FieldValue, StringComparison.OrdinalIgnoreCase))
            {
                data.QueueId = rule.TargetQueueId;
                break;
            }
        }
        // ── End Assignment Rules ──
        await _context.AddAsync(data);
        if (data.QueueId.HasValue)
        {
            var queueMembers = await _context.Set<CRM.Models.QueueMember>()
                .Where(x => x.QueueId == data.QueueId.Value)
                .ToListAsync(cancellationToken);
            foreach (var member in queueMembers)
            {
                var notification = new CRM.Models.Notification(
                    member.UserId,
                    "New Lead Assigned to Your Queue",
                    $"Lead '{data.FirstName} {data.LastName}' was auto-assigned to your queue",
                    "Lead",
                    data.Id
                );
                await _context.AddAsync(notification, cancellationToken);
            }
        }
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex)
        {
            _logger.LogError(ex, "DbUpdateException saving lead. Inner: {InnerMessage}", ex.InnerException?.Message);
            throw;
        }

        if (data.LeadStateId.HasValue)
        {
            await _context.Entry(data).Reference(l => l.LeadState).LoadAsync(cancellationToken);
        }

        var _event = _mapper.Map<LeadCreatedDomainEvent>(data);
        data.AddDomainEvent(_event);
        // Workflow rules (WF1) run once the command's transaction is committed (WorkflowDispatchBehavior).
        if (!string.IsNullOrEmpty(data.TenantId)) _workflows.Add(CRM.Workflows.WorkflowEvent.LeadCreated(data.TenantId, data.Id));
        return _mapper.Map<LeadResult>(data);
    }

    /// <summary>
    /// Refuses a lead whose email or phone already belongs to one in this tenant.
    ///
    /// The check above this one calls FindAsync(request.Id), which only asks whether that primary
    /// key is taken — and every create generates a fresh Guid, so it never fires. Until now the
    /// only thing stopping the same person being entered twice was a check in the browser, run
    /// against the leads that screen had loaded. That screen fetches 1000, so past 1000 leads the
    /// protection quietly stopped applying, and it was never enforced for any other caller.
    ///
    /// Email and phone only. The browser also treats a matching full name or account as a
    /// duplicate, which is reasonable for a warning someone can read and dismiss, but this is a
    /// hard refusal and two different people share a name often enough that it would start
    /// rejecting real ones.
    ///
    /// Tenant scoping repeats the predicate the read paths use (GetPageLead, GetAllLead) rather
    /// than relying on a global filter — this DbContext has none, so leaving it out would compare
    /// against other tenants' leads.
    ///
    /// The match deliberately ignores who owns the existing lead: the reads narrow by CreatedBy
    /// and department, but a duplicate is still a duplicate when it belongs to a colleague. For
    /// the same reason the message names only the value the caller already sent, never anything
    /// about the record it collided with.
    /// </summary>
    // Fully qualified: this file has `using static System.Runtime.InteropServices.JavaScript.JSType`
    // at the top, and JSType nests a type called Task, so a bare `Task` return type binds to that
    // one and the method will not compile.
    private async System.Threading.Tasks.Task GuardAgainstDuplicateContactDetails(CreateLead request, CancellationToken cancellationToken)
    {
        var email = request.Email?.Trim();
        var phone = request.Phone?.Trim();
        var hasEmail = !string.IsNullOrWhiteSpace(email);
        var hasPhone = !string.IsNullOrWhiteSpace(phone);
        if (!hasEmail && !hasPhone)
        {
            return;
        }

        // The tenant query filter limits this to the caller's tenant: duplicates are per tenant.
        var tenantLeads = _context.Set<Lead>()
            .AsNoTracking();

        if (hasEmail)
        {
            var normalisedEmail = email!.ToLower();
            var emailTaken = await tenantLeads
                .AnyAsync(l => l.Email != null && l.Email.Trim().ToLower() == normalisedEmail, cancellationToken);
            if (emailTaken)
            {
                throw new Exceptions.LeadAlreadyExistsException($"A lead with the email \"{email}\" already exists.");
            }
        }

        if (hasPhone)
        {
            // Compared with spaces removed on both sides, so "0100 123 4567" and "01001234567"
            // are the same number. EF Core translates Replace to SQL REPLACE.
            var normalisedPhone = phone!.Replace(" ", string.Empty);
            var phoneTaken = await tenantLeads
                .AnyAsync(l => l.Phone != null && l.Phone.Replace(" ", string.Empty) == normalisedPhone, cancellationToken);
            if (phoneTaken)
            {
                throw new Exceptions.LeadAlreadyExistsException($"A lead with the phone number \"{phone}\" already exists.");
            }
        }
    }
}