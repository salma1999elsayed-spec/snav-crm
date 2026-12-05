using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.PricebookEntry.Features.UpdatingPricebookEntry.V1;
using CRM.Models;

/// <param name="UseStandardPrice">Null keeps the stored setting. While on, ListPrice is ignored and the entry follows the standard price.</param>
public record UpdatePricebookEntry(Guid Id, decimal ListPrice, bool IsActive, bool? UseStandardPrice = null) : ICommand<PricebookEntryResult>, IInternalCommand;
public record PricebookEntryUpdatedDomainEvent(Guid Id, decimal ListPrice, bool IsActive) : IDomainEvent;

public class UpdatePricebookEntryValidator : AbstractValidator<UpdatePricebookEntry>
{
    public UpdatePricebookEntryValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.ListPrice).GreaterThanOrEqualTo(0);
    }
}

public class UpdatePricebookEntryHandler : ICommandHandler<UpdatePricebookEntry, PricebookEntryResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdatePricebookEntryHandler> _logger;
    private readonly IMapper _mapper;
    public UpdatePricebookEntryHandler(ApplicationDbContext context, ILogger<UpdatePricebookEntryHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<PricebookEntryResult> Handle(UpdatePricebookEntry request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.PricebookEntry>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var book = await _context.Set<CRM.Models.PriceBook>().AsNoTracking().Where(x => x.Id == exist.PriceBookId)
            .Select(x => new { x.IsStandard, x.Currency }).FirstOrDefaultAsync(cancellationToken);
        var inStandardBook = book?.IsStandard == true;
        var useStandard = !inStandardBook && (request.UseStandardPrice ?? exist.UseStandardPrice);
        if (useStandard && !await SellableEntry.SameCurrencyAsStandardAsync(_context, book?.Currency, cancellationToken))
            throw new BuildingBlocks.Exceptions.ValidationException("This price book is in another currency than the Standard Price Book, so it cannot use the standard price. Enter a list price.");
        var price = request.ListPrice;
        if (useStandard)
        {
            price = await StandardPrice.ForProductAsync(_context, exist.ProductId, cancellationToken)
                ?? throw new BuildingBlocks.Exceptions.ValidationException("This product has no standard price to use yet. Add it to the Standard Price Book first.");
        }

        var entry = exist with
        {
            ListPrice = price,
            IsActive = request.IsActive,
            UseStandardPrice = useStandard,
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);

        // A new standard price reaches every book that inherits it.
        if (inStandardBook)
            await StandardPrice.CascadeAsync(_context, exist.ProductId, price, cancellationToken);

        var _event = _mapper.Map<PricebookEntryUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        // The answer names the entry's product (ProductName, ProductCode), as a read does.
        await _context.Entry(exist).Reference(x => x.Product).LoadAsync(cancellationToken);
        entry.Product = exist.Product;
        return _mapper.Map<PricebookEntryResult>(entry);
    }
}
