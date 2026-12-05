using Ardalis.GuardClauses;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Opportunity.Features.CreatingOpportunity.V1;
using BuildingBlocks.Web;
using CRM.Models;

public record CreateOpportunity(
    string? Code, string? Name, string? Description, string? ArabicDescription, DateTime? ExpectedCloseDate,
    string? Note, Guid? SectorId, string? AssignTo, string? CurrencyId, Guid? AccountId,
    Guid? OpportunityStageId, Guid? OpportunityTypeId, string? ClosedLostCase, DateTime? ClosedDate,
    decimal? Amount, int? Probability, string? ForecastCategory, string? LeadSource, string? NextStep,
    Guid? PrimaryCampaignId = null,
    // The contact the deal is with: saved as its primary contact role (OpportunityPrimaryContact).
    Guid? PrimaryContactId = null, string? PrimaryContactRole = null,
    // The price book the deal sells from: its products come from that book only.
    Guid? PriceBookId = null,
    // The channel the deal came in on (CRM.Shared.SourceChannels, any case; normalized). Not given: Manual.
    string? SourceChannel = null
    ) : ICommand<OpportunityResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record OpportunityCreatedDomainEvent : OpportunityResult, IDomainEvent;

public class CreateOpportunityValidator : AbstractValidator<CreateOpportunity>
{
    public CreateOpportunityValidator()
    {
        // The deal's name: Name, else Description (the screens send the name there, as the gateway's request had no Name).
        RuleFor(x => OpportunityName.Of(x.Name, x.Description)).NotEmpty().WithMessage("'Name' must not be empty.").OverridePropertyName("Name");
        RuleFor(x => x.AccountId).NotEmpty().NotEqual(Guid.Empty).WithMessage("Choose the account the opportunity is for.");
        RuleFor(x => x.ExpectedCloseDate).NotEmpty();
        RuleFor(x => x.OpportunityStageId).NotEmpty().NotEqual(Guid.Empty).WithMessage("Choose the opportunity's stage.");
        RuleFor(x => x.SourceChannel).Must(CRM.Shared.SourceChannels.IsValidOrEmpty).WithMessage(CRM.Shared.SourceChannels.ValidationMessage);
    }
}

public class CreateOpportunityHandler : ICommandHandler<CreateOpportunity, OpportunityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOpportunityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;
    public CreateOpportunityHandler(ApplicationDbContext context, ILogger<CreateOpportunityHandler> logger, IMapper mapper, IOpportunityValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<OpportunityResult> Handle(CreateOpportunity request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOpportunity), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<Opportunity>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.OpportunityAlreadyExistsException();
        }

        // Checked here as well as in the validator: the gRPC path does not always run it, and a create
        // without an account or stage otherwise fails on the INSERT as a bare 500.
        if (request.AccountId is null || request.AccountId == Guid.Empty)
        {
            throw new BuildingBlocks.Exceptions.ValidationException("Choose the account the opportunity is for.");
        }
        if (request.OpportunityStageId is null || request.OpportunityStageId == Guid.Empty)
        {
            throw new BuildingBlocks.Exceptions.ValidationException("Choose the opportunity's stage.");
        }
        if (!await _context.Set<Account>().AnyAsync(a => a.Id == request.AccountId, cancellationToken))
        {
            throw new BuildingBlocks.Exceptions.ValidationException("The account for this opportunity was not found.");
        }
        // A competitor takes no opportunities (the account's Type).
        await CRM.AccountType.AccountTypeRules.EnsureAllowsAsync(_context, request.AccountId, CRM.AccountType.AccountRecordKind.Opportunity, cancellationToken);
        if (!await _context.Set<CRM.Models.OpportunityStage>().AnyAsync(s => s.Id == request.OpportunityStageId, cancellationToken))
        {
            throw new BuildingBlocks.Exceptions.ValidationException("The opportunity stage was not found.");
        }

        await _validations.AddValidation(request, cancellationToken);
        await CRM.Opportunity.OpportunityPriceBook.EnsureUsableAsync(_context, request.PriceBookId, cancellationToken);

        var sourceChannel = CRM.Shared.SourceChannels.NormalizeOrThrow(request.SourceChannel) ?? CRM.Shared.SourceChannels.Manual;
        var dataa = _mapper.Map<Opportunity>(request);
        dataa.Name = OpportunityName.Of(request.Name, request.Description)!;
        dataa.PriceBookId = request.PriceBookId;
        dataa.SourceChannel = sourceChannel;
        dataa.PrimaryCampaignId = await CRM.Campaign.CampaignLinks.ExistingOrNullAsync(_context, request.PrimaryCampaignId, cancellationToken);
        dataa.LastModified = DateTime.UtcNow;
        dataa.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        // Created with its contact (from the contact's page, say): the contact is the deal's primary
        // contact role in the same save, so its Contact Roles do not read (0).
        if (request.PrimaryContactId is { } primaryContactId && primaryContactId != Guid.Empty)
        {
            await CRM.Opportunity.OpportunityPrimaryContact.AddAsync(_context, dataa.Id, primaryContactId, request.PrimaryContactRole, cancellationToken);
        }
        // The stage it starts in, so the stage history covers the whole life of the deal.
        if (dataa.OpportunityStageId.HasValue)
        {
            var stageName = await _context.Set<CRM.Models.OpportunityStage>()
                .Where(s => s.Id == dataa.OpportunityStageId).Select(s => s.Description).FirstOrDefaultAsync(cancellationToken);
            CRM.RecordHistory.RecordHistoryLog.Track(_context, CRM.RecordHistory.HistoryEntities.Opportunity, dataa.Id,
                CRM.RecordHistory.HistoryFields.Stage, null, stageName ?? dataa.OpportunityStageId.ToString(), _userProvider.GetCurrentUserId());
            // A deal entered already won makes its account a customer, as a deal moved to Closed Won does.
            if (CRM.Account.AccountWonDeal.IsClosedWon(stageName))
            {
                await CRM.Account.AccountWonDeal.ApplyAsync(_context, dataa.AccountId, _userProvider.GetCurrentUserId(), cancellationToken);
            }
        }
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<OpportunityCreatedDomainEvent>(dataa);
        dataa.AddDomainEvent(_event);
        return _mapper.Map<OpportunityResult>(dataa);
    }
}
/// <summary>
/// A deal's name from a request: Name, else Description. The screens send the name as Description (the old gateway's
/// Create/UpdateOpportunityRequest had no Name), so a request with only Description still names the deal.
/// </summary>
public static class OpportunityName
{
    public static string? Of(string? name, string? description) =>
        !string.IsNullOrWhiteSpace(name) ? name.Trim()
        : !string.IsNullOrWhiteSpace(description) ? description.Trim()
        : null;
}
