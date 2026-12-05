// CRM/OrderLineItem/Features/UpdatingOrderLineItem/V1/UpdateOrderLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.OrderLineItem.Features.UpdatingOrderLineItem.V1;
using CRM.Models;

public record UpdateOrderLineItem(Guid Id, decimal Quantity, decimal UnitPrice, decimal Discount) : ICommand<OrderLineItemResult>, IInternalCommand;
public record OrderLineItemUpdatedDomainEvent(Guid Id, Guid OrderId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice) : IDomainEvent;

public class UpdateOrderLineItemValidator : AbstractValidator<UpdateOrderLineItem>
{
    public UpdateOrderLineItemValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.UnitPrice).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Discount).InclusiveBetween(0, 100);
    }
}

public class UpdateOrderLineItemHandler : ICommandHandler<UpdateOrderLineItem, OrderLineItemResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateOrderLineItemHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateOrderLineItemHandler(ApplicationDbContext context, ILogger<UpdateOrderLineItemHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<OrderLineItemResult> Handle(UpdateOrderLineItem request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateOrderLineItem), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.OrderLineItem>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var order = await OrderLineItemRules.GetEditableOrderAsync(_context, exist.OrderId, cancellationToken);

        var entry = exist with
        {
            Quantity = request.Quantity,
            UnitPrice = request.UnitPrice,
            Discount = request.Discount,
            // Same formula as the OrderLineItem constructor.
            TotalPrice = request.Quantity * request.UnitPrice * (1 - request.Discount / 100)
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);

        await OrderLineItemRules.RecalculateTotalAsync(_context, order, cancellationToken);

        var _event = _mapper.Map<OrderLineItemUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<OrderLineItemResult>(entry);
    }
}
