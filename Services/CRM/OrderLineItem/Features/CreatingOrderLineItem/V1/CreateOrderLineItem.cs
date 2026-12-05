// CRM/OrderLineItem/Features/CreatingOrderLineItem/V1/CreateOrderLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.OrderLineItem.Features.CreatingOrderLineItem.V1;
using CRM.Models;

public record CreateOrderLineItem(Guid OrderId, Guid PricebookEntryId, decimal Quantity, decimal? UnitPrice, decimal Discount) : ICommand<OrderLineItemResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record OrderLineItemCreatedDomainEvent(Guid Id, Guid OrderId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice) : IDomainEvent;

public class CreateOrderLineItemValidator : AbstractValidator<CreateOrderLineItem>
{
    public CreateOrderLineItemValidator()
    {
        RuleFor(x => x.OrderId).NotEmpty();
        RuleFor(x => x.PricebookEntryId).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.UnitPrice).GreaterThanOrEqualTo(0).When(x => x.UnitPrice.HasValue);
        RuleFor(x => x.Discount).InclusiveBetween(0, 100);
    }
}

public class CreateOrderLineItemHandler : ICommandHandler<CreateOrderLineItem, OrderLineItemResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOrderLineItemHandler> _logger;
    private readonly IMapper _mapper;
    public CreateOrderLineItemHandler(ApplicationDbContext context, ILogger<CreateOrderLineItemHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<OrderLineItemResult> Handle(CreateOrderLineItem request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOrderLineItem), request);
        Guard.Against.Null(request, nameof(request));

        var order = await OrderLineItemRules.GetEditableOrderAsync(_context, request.OrderId, cancellationToken);

        // Active entry, product and price book, in the order's opportunity's currency (SellableEntry).
        var pricebookEntry = await CRM.PricebookEntry.SellableEntry.EnsureAsync(_context, request.PricebookEntryId, order.OpportunityId, cancellationToken);

        var unitPrice = request.UnitPrice ?? pricebookEntry.ListPrice;
        var newEntity = new CRM.Models.OrderLineItem(request.OrderId, request.PricebookEntryId, request.Quantity, unitPrice, request.Discount)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;

        await OrderLineItemRules.RecalculateTotalAsync(_context, order, cancellationToken);

        var _event = _mapper.Map<OrderLineItemCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<OrderLineItemResult>(entry);
    }
}
