// CRM/QuoteLineItem/Features/UpdatingQuoteLineItem/V1/UpdateQuoteLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.QuoteLineItem.Features.UpdatingQuoteLineItem.V1;
using CRM.Models;

public record UpdateQuoteLineItem(Guid Id, decimal Quantity, decimal UnitPrice, decimal Discount) : ICommand<QuoteLineItemResult>, IInternalCommand;
public record QuoteLineItemUpdatedDomainEvent(Guid Id, Guid QuoteId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice) : IDomainEvent;

public class UpdateQuoteLineItemValidator : AbstractValidator<UpdateQuoteLineItem>
{
    public UpdateQuoteLineItemValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.UnitPrice).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Discount).InclusiveBetween(0, 100);
    }
}

public class UpdateQuoteLineItemHandler : ICommandHandler<UpdateQuoteLineItem, QuoteLineItemResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateQuoteLineItemHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateQuoteLineItemHandler(ApplicationDbContext context, ILogger<UpdateQuoteLineItemHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QuoteLineItemResult> Handle(UpdateQuoteLineItem request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateQuoteLineItem), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.QuoteLineItem>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        await CRM.Quote.ErpQuotes.ThrowIfFromErpAsync(_context, exist.QuoteId, cancellationToken);

        var entry = exist with
        {
            Quantity = request.Quantity,
            UnitPrice = request.UnitPrice,
            Discount = request.Discount,
            // Same formula as the QuoteLineItem constructor.
            TotalPrice = request.Quantity * request.UnitPrice * (1 - request.Discount / 100)
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<QuoteLineItemUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<QuoteLineItemResult>(entry);
    }
}
