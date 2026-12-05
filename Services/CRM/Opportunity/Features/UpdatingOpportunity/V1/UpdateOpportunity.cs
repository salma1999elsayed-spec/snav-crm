using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Opportunity.Features.UpdatingOpportunity.V1;
using CRM.Models;
using CRM.Opportunitys;
using BuildingBlocks.Web;
using Mapster;
public record UpdateOpportunity(Guid Id,
    string? Code, string? Name, string? Description, string? ArabicDescription, DateTime? ExpectedCloseDate,
    string? Note, Guid? SectorId, string? AssignTo, string? CurrencyId, Guid? AccountId,
    Guid? OpportunityStageId, Guid? OpportunityTypeId, string? ClosedLostCase, DateTime? ClosedDate,
    decimal? Amount, int? Probability, string? ForecastCategory, string? LeadSource, string? NextStep,
    Guid? PrimaryCampaignId = null,
    // Unset keeps the stored price book.
    Guid? PriceBookId = null,
    // The channel the deal came in on (CRM.Shared.SourceChannels, any case). Not sent keeps the stored one.
    string? SourceChannel = null
  ) : ICommand<OpportunityResult>, IInternalCommand;
public record OpportunityUpdatedDomainEvent : OpportunityResult, IDomainEvent;
public class UpdateOpportunityValidator : AbstractValidator<UpdateOpportunity>
{
    public UpdateOpportunityValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        // A blank Name takes Description (the screens' name field), else the stored name stays: see OpportunityName.
        RuleFor(x => x.SourceChannel).Must(CRM.Shared.SourceChannels.IsValidOrEmpty).WithMessage(CRM.Shared.SourceChannels.ValidationMessage);
    }
}
public class UpdateOpportunityHandler : ICommandHandler<UpdateOpportunity, OpportunityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateOpportunityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public UpdateOpportunityHandler(ApplicationDbContext context, ILogger<UpdateOpportunityHandler> logger, IMapper mapper, IOpportunityValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }
    public async Task<OpportunityResult> Handle(UpdateOpportunity request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateOpportunity), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Opportunity>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        await _validations.UpdateValidation(_mapper.Map<UpdateOpportunity>(request), cancellationToken);

        var wasClosedWonBefore = false;
        if (exist.OpportunityStageId.HasValue)
        {
            var previousStage = await _context.Set<CRM.Models.OpportunityStage>().FindAsync(exist.OpportunityStageId.Value, cancellationToken);
            wasClosedWonBefore = CRM.Account.AccountWonDeal.IsClosedWon(previousStage?.Description);
        }

        if (request.PriceBookId is { } newPriceBookId && newPriceBookId != exist.PriceBookId)
        {
            await CRM.Opportunity.OpportunityPriceBook.EnsureUsableAsync(_context, newPriceBookId, cancellationToken);
        }

        var oldStageId = exist.OpportunityStageId;
        // Unset (or Guid.Empty from an unset proto string) keeps the stored stage and account: an
        // empty id would fail the foreign key with a bare 500.
        var stageId = request.OpportunityStageId is { } sid && sid != Guid.Empty ? sid : exist.OpportunityStageId;
        var accountId = request.AccountId is { } aid && aid != Guid.Empty ? aid : exist.AccountId;
        var stageName = stageId.HasValue
            ? (await _context.Set<CRM.Models.OpportunityStage>().FindAsync(stageId.Value, cancellationToken))?.Description
            : null;
        var closedLost = (stageName ?? "").Contains("lost", StringComparison.OrdinalIgnoreCase);
        // The lost reason belongs to a Closed Lost deal: closing a deal lost needs one, and any other
        // stage (a win, or a deal reopened) has none. A deal closed lost before the rule still edits.
        var lostReason = string.IsNullOrWhiteSpace(request.ClosedLostCase) ? exist.ClosedLostCase : request.ClosedLostCase.Trim();
        if (!closedLost) { lostReason = null; }
        else if (stageId != oldStageId && string.IsNullOrWhiteSpace(lostReason))
        {
            throw new BuildingBlocks.Exceptions.ValidationException("A Closed Lost opportunity needs a lost reason (ClosedLostCase).");
        }
        // A stage change without a probability takes the stage's, so the forecast follows the stage.
        var probability = request.Probability
            ?? (stageId != oldStageId && stageName is not null
                ? CRM.Leads.Features.ConvertToOpportunity.V1.LeadToOpportunityHandler.StageProbability(stageName)
                : exist.Probability);
        var entry = exist with
        {
            ArabicDescription = request.ArabicDescription,
            Code = request.Code,
            Name = CRM.Opportunity.Features.CreatingOpportunity.V1.OpportunityName.Of(request.Name, request.Description) ?? exist.Name,
            SectorId = request.SectorId,
            ClosedDate = request.ClosedDate,
            AccountId = accountId,
            CurrencyId = request.CurrencyId,
            Note = request.Note,
            // Neither was copied before, so an edited close date and a lost reason were never saved.
            ExpectedCloseDate = request.ExpectedCloseDate ?? exist.ExpectedCloseDate,
            ClosedLostCase = lostReason,
            OpportunityStageId = stageId,
            OpportunityTypeId = request.OpportunityTypeId,
            AssignTo = request.AssignTo,
            Description = request.Description,
            // Not every caller sends these (the gRPC update had no field for them until now), and an
            // unsent value used to overwrite the stored one with null: editing an opportunity erased
            // its amount. Unset keeps what is there.
            Amount = request.Amount ?? exist.Amount,
            Probability = probability,
            ForecastCategory = request.ForecastCategory ?? exist.ForecastCategory,
            LeadSource = request.LeadSource ?? exist.LeadSource,
            PriceBookId = request.PriceBookId ?? exist.PriceBookId,
            NextStep = request.NextStep ?? exist.NextStep,
            SourceChannel = CRM.Shared.SourceChannels.NormalizeOrThrow(request.SourceChannel) ?? exist.SourceChannel,
            LastModified = DateTime.UtcNow,
            LastModifiedBy = _userProvider.GetCurrentUserId() ?? "",
        };
        entry.CreatedBy = entry.CreatedBy ?? _userProvider.GetCurrentUserId() ?? "0";
        entry.LastModified = DateTime.UtcNow;
        entry.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";
        // Not sent (or not a campaign) keeps the deal's attribution: most edits do not touch it.
        entry.PrimaryCampaignId = await CRM.Campaign.CampaignLinks.ExistingOrNullAsync(_context, request.PrimaryCampaignId, cancellationToken)
            ?? exist.PrimaryCampaignId;
        await CRM.RecordHistory.OwnerChange.ApplyAsync(_context, CRM.RecordHistory.HistoryEntities.Opportunity, exist.Id,
            exist.AssignTo, request.AssignTo, _userProvider.GetCurrentUserId(), cancellationToken);
        _context.Entry(exist).CurrentValues.SetValues(entry);

        if (oldStageId != entry.OpportunityStageId)
        {
            var stageNames = await _context.Set<CRM.Models.OpportunityStage>()
                .Where(s => s.Id == oldStageId || s.Id == entry.OpportunityStageId)
                .ToDictionaryAsync(s => s.Id, s => s.Description, cancellationToken);
            string? StageName(Guid? id) => id.HasValue && stageNames.TryGetValue(id.Value, out var n) ? n : id?.ToString();
            CRM.RecordHistory.RecordHistoryLog.Track(_context, CRM.RecordHistory.HistoryEntities.Opportunity, entry.Id,
                CRM.RecordHistory.HistoryFields.Stage, StageName(oldStageId), StageName(entry.OpportunityStageId), _userProvider.GetCurrentUserId());
        }

        // ── Closed Won Automation: auto-create a Draft Contract + Order ──
        if (!wasClosedWonBefore && request.OpportunityStageId.HasValue)
        {
            var newStage = await _context.Set<CRM.Models.OpportunityStage>().FindAsync(request.OpportunityStageId.Value, cancellationToken);
            // By name, as on create: "closed won" or " Closed Won" is the same stage.
            if (CRM.Account.AccountWonDeal.IsClosedWon(newStage?.Description))
            {
                // The account that bought is a customer now (Lifecycle Status and Type), with its history.
                await CRM.Account.AccountWonDeal.ApplyAsync(_context, entry.AccountId, _userProvider.GetCurrentUserId(), cancellationToken);
                var alreadyHasContract = await _context.Set<CRM.Models.Contract>().AnyAsync(c => c.OpportunityId == entry.Id, cancellationToken);
                if (!alreadyHasContract && entry.AccountId.HasValue)
                {
                    var contract = new CRM.Models.Contract(
                        $"CON-AUTO-{entry.Code ?? entry.Id.ToString().Substring(0, 8)}",
                        entry.AccountId.Value,
                        entry.Id,
                        DateTime.UtcNow,
                        DateTime.UtcNow.AddYears(1),
                        "Draft",
                        null,
                        entry.Amount
                    );
                    await _context.AddAsync(contract, cancellationToken);
                    await _context.SaveChangesAsync(cancellationToken);

                    var syncedQuote = await _context.Set<CRM.Models.Quote>()
                        .FirstOrDefaultAsync(q => q.OpportunityId == entry.Id && q.IsSynced, cancellationToken);

                    var order = new CRM.Models.Order(
                        $"ORD-AUTO-{entry.Code ?? entry.Id.ToString().Substring(0, 8)}",
                        entry.AccountId.Value,
                        entry.Id,
                        contract.Id,
                        syncedQuote?.Id,
                        "Draft",
                        DateTime.UtcNow,
                        entry.Amount
                    );
                    await _context.AddAsync(order, cancellationToken);
                }
            }
        }
        // ── End Closed Won Automation ──

        var _event = _mapper.Map<OpportunityUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<OpportunityResult>(entry);
    }
}