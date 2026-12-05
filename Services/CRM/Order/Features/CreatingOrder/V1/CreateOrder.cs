// CRM/Order/Features/CreatingOrder/V1/CreateOrder.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Order.Features.CreatingOrder.V1;
using CRM.Models;

public record CreateOrder(string OrderNumber, Guid AccountId, Guid? OpportunityId, Guid? ContractId, Guid? QuoteId,
    string Status, DateTime? OrderDate) : ICommand<OrderResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record OrderCreatedDomainEvent(Guid Id, string OrderNumber, Guid AccountId, Guid? OpportunityId, Guid? ContractId, Guid? QuoteId,
    string Status, DateTime? OrderDate, decimal? TotalAmount) : IDomainEvent;

public class CreateOrderValidator : AbstractValidator<CreateOrder>
{
    public CreateOrderValidator()
    {
        RuleFor(x => x.OrderNumber).NotEmpty().MaximumLength(50);
        RuleFor(x => x.AccountId).NotEmpty();
    }
}

public class CreateOrderHandler : ICommandHandler<CreateOrder, OrderResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOrderHandler> _logger;
    private readonly IMapper _mapper;
    public CreateOrderHandler(ApplicationDbContext context, ILogger<CreateOrderHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<OrderResult> Handle(CreateOrder request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOrder), request);
        Guard.Against.Null(request, nameof(request));

        var accountExists = await _context.Set<Account>().AnyAsync(x => x.Id == request.AccountId, cancellationToken);
        if (!accountExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})");
        // An order needs a customer: not a prospect, nor a competitor (the account's Type).
        await CRM.AccountType.AccountTypeRules.EnsureAllowsAsync(_context, request.AccountId, CRM.AccountType.AccountRecordKind.Order, cancellationToken);


        if (request.ContractId.HasValue)
            await CRM.Order.OrderContractRules.EnsureUsableAsync(_context, request.ContractId.Value, request.AccountId, request.OrderDate, cancellationToken);
        decimal? totalAmount = null;
        if (request.QuoteId.HasValue)
        {
            totalAmount = await _context.Set<CRM.Models.QuoteLineItem>()
                .Where(x => x.QuoteId == request.QuoteId.Value)
                .SumAsync(x => x.TotalPrice, cancellationToken);
        }

        var newEntity = new CRM.Models.Order(request.OrderNumber, request.AccountId, request.OpportunityId, request.ContractId,
            request.QuoteId, request.Status, request.OrderDate, totalAmount)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        await _context.SaveChangesAsync(cancellationToken);

        // If created from a Quote, copy its line items into OrderLineItem
        if (request.QuoteId.HasValue)
        {
            var quoteLineItems = await _context.Set<CRM.Models.QuoteLineItem>()
                .Where(x => x.QuoteId == request.QuoteId.Value)
                .ToListAsync(cancellationToken);

            foreach (var qli in quoteLineItems)
            {
                var orderLineItem = new CRM.Models.OrderLineItem(entry.Id, qli.PricebookEntryId, qli.Quantity, qli.UnitPrice, qli.Discount);
                await _context.AddAsync(orderLineItem, cancellationToken);
            }
            await _context.SaveChangesAsync(cancellationToken);
        }

        var _event = _mapper.Map<OrderCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<OrderResult>(entry);
    }
}