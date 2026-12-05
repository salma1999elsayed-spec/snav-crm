// CRM/Order/Features/UpdatingOrder/V1/UpdateOrder.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.Order.Features.UpdatingOrder.V1;
using CRM.Models;

// ContractId: null keeps the contract, empty clears it.
public record UpdateOrder(Guid Id, string Status, DateTime? OrderDate, string? ContractId = null) : ICommand<OrderResult>, IInternalCommand;
public record OrderUpdatedDomainEvent(Guid Id, string OrderNumber, Guid AccountId, Guid? OpportunityId, Guid? ContractId, Guid? QuoteId,
    string Status, DateTime? OrderDate, decimal? TotalAmount) : IDomainEvent;

public class UpdateOrderValidator : AbstractValidator<UpdateOrder>
{
    public UpdateOrderValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public class UpdateOrderHandler : ICommandHandler<UpdateOrder, OrderResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateOrderHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateOrderHandler(ApplicationDbContext context, ILogger<UpdateOrderHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<OrderResult> Handle(UpdateOrder request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Order>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        if (exist.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException(CRM.Order.ErpOrders.ReadOnlyMessage(exist.OrderNumber));

        // Lock: once an Order is Activated, only a status change (e.g. to Fulfilled/Cancelled) is allowed — no other edits
        if (exist.Status == "Activated" && request.Status == "Activated")
            throw new BuildingBlocks.Exceptions.ServiceDomainException("This Order is already Activated and cannot be edited further. Only its status may move to Fulfilled or Cancelled.");

        var contractId = exist.ContractId;
        if (request.ContractId is not null)
        {
            Guid? requested = Guid.TryParse(request.ContractId, out var parsed) && parsed != Guid.Empty ? parsed : null;
            if (requested != exist.ContractId)
            {
                if (exist.Status != "Draft")
                    throw new BuildingBlocks.Exceptions.ServiceDomainException("Only a Draft Order can change its Contract.");
                if (requested.HasValue)
                    await CRM.Order.OrderContractRules.EnsureUsableAsync(_context, requested.Value, exist.AccountId, request.OrderDate ?? exist.OrderDate, cancellationToken);
                contractId = requested;
            }
        }

        var entry = exist with
        {
            Status = request.Status,
            OrderDate = request.OrderDate,
            ContractId = contractId
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<OrderUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<OrderResult>(entry);
    }
}