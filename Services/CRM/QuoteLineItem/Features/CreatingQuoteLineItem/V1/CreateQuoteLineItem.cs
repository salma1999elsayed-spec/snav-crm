// CRM/QuoteLineItem/Features/CreatingQuoteLineItem/V1/CreateQuoteLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.QuoteLineItem.Features.CreatingQuoteLineItem.V1;
using CRM.Models;

public record CreateQuoteLineItem(Guid QuoteId, Guid PricebookEntryId, decimal Quantity, decimal? UnitPrice, decimal Discount) : ICommand<QuoteLineItemResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record QuoteLineItemCreatedDomainEvent(Guid Id, Guid QuoteId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice) : IDomainEvent;

public class CreateQuoteLineItemValidator : AbstractValidator<CreateQuoteLineItem>
{
    public CreateQuoteLineItemValidator()
    {
        RuleFor(x => x.QuoteId).NotEmpty();
        RuleFor(x => x.PricebookEntryId).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.Discount).InclusiveBetween(0, 100);
    }
}

public class CreateQuoteLineItemHandler : ICommandHandler<CreateQuoteLineItem, QuoteLineItemResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateQuoteLineItemHandler> _logger;
    private readonly IMapper _mapper;
    public CreateQuoteLineItemHandler(ApplicationDbContext context, ILogger<CreateQuoteLineItemHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QuoteLineItemResult> Handle(CreateQuoteLineItem request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateQuoteLineItem), request);
        Guard.Against.Null(request, nameof(request));

        var quote = await _context.Set<CRM.Models.Quote>().AsNoTracking().Where(x => x.Id == request.QuoteId)
            .Select(x => new { x.OpportunityId }).FirstOrDefaultAsync(cancellationToken);
        if (quote is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Quote with this Id ({request.QuoteId})");
        await CRM.Quote.ErpQuotes.ThrowIfFromErpAsync(_context, request.QuoteId, cancellationToken);

        // Active entry, product and price book, in the quote's opportunity's currency (SellableEntry).
        var pricebookEntry = await CRM.PricebookEntry.SellableEntry.EnsureAsync(_context, request.PricebookEntryId, quote.OpportunityId, cancellationToken);

        var unitPrice = request.UnitPrice ?? pricebookEntry.ListPrice;

        var newEntity = new CRM.Models.QuoteLineItem(request.QuoteId, request.PricebookEntryId, request.Quantity, unitPrice, request.Discount)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<QuoteLineItemCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<QuoteLineItemResult>(entry);
    }
}