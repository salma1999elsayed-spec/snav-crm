using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Opportunity.Features.UpdatingStateOpportunity.V1;
using CRM.Models;
using CRM.Opportunitys;
using BuildingBlocks.Web;
using Mapster;
using Microsoft.EntityFrameworkCore;

public record UpdateStateOpportunity(Guid Id,Guid State
  ) : ICommand<UpdateStateOpportunityResult>, IInternalCommand;

public record UpdateStateOpportunityResult(OpportunityResult? result

);


public record OpportunityUpdatedDomainEvent(Guid Id, Guid State
) : IDomainEvent;
    
public class UpdateStateOpportunityValidator : AbstractValidator<UpdateStateOpportunity>
{
    public UpdateStateOpportunityValidator()
    {
        RuleFor(x => x.Id).NotEmpty().NotNull();
        RuleFor(x => x.State).NotEmpty().NotNull();
    }
}

public class UpdateStateOpportunityHandler : ICommandHandler<UpdateStateOpportunity, UpdateStateOpportunityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateStateOpportunityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateStateOpportunityHandler(ApplicationDbContext context, ILogger<UpdateStateOpportunityHandler> logger, IMapper mapper, IOpportunityValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateStateOpportunityResult> Handle(UpdateStateOpportunity request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateStateOpportunity), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Opportunity>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        // A closed deal (Closed Won / Closed Lost) keeps the approval status it closed with.
        await CRM.Opportunity.OpportunityClosed.EnsureApprovalCanChangeAsync(_context, exist.OpportunityStageId, cancellationToken);

        // An approval status the tenant has (Open, Pending Approval, Approved, Rejected). An unknown id
        // used to fail on the foreign key as a bare 500.
        var states = _context.Set<CRM.OpportunityState.Models.OpportunityState>();
        var state = await states.AsNoTracking().FirstOrDefaultAsync(s => s.Id == request.State, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.ValidationException("That approval status does not exist for this tenant.");
        var previousName = exist.OpportunityStateId is Guid previousId
            ? await states.AsNoTracking().Where(s => s.Id == previousId).Select(s => s.Name).FirstOrDefaultAsync(cancellationToken)
            : null;

        var changed = exist.OpportunityStateId != request.State;
        var entry = exist with
        {
        };
        entry.OpportunityStateId = request.State;
        entry.CreatedBy = entry.CreatedBy?? _userProvider.GetCurrentUserId() ?? "0";
        entry.LastModified = DateTime.UtcNow;
        entry.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";
        _context.Entry(exist).CurrentValues.SetValues(entry);

        // The approval history: who moved it, from what, to what, and when.
        if (changed)
        {
            CRM.RecordHistory.RecordHistoryLog.Track(_context, CRM.RecordHistory.HistoryEntities.Opportunity, exist.Id,
                CRM.RecordHistory.HistoryFields.ApprovalStatus, previousName, state.Name, _userProvider.GetCurrentUserId());
        }

        var _event = _mapper.Map<OpportunityUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        // The saved deal with its status by name (OpportunityResponse.OpportunityState), so the caller can
        // show what the server holds. Mapping the deal straight to this result left it empty.
        entry.OpportunityState = state;
        return new UpdateStateOpportunityResult(_mapper.Map<OpportunityResult>(entry));

    }
}
