// CRM/PricebookEntry/Features/DeletingPricebookEntry/V1/DeletePricebookEntry.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.PricebookEntry.Features.DeletingPricebookEntry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeletePricebookEntry(Guid Id) : ICommand<bool>;

public class DeletePricebookEntryHandler : ICommandHandler<DeletePricebookEntry, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeletePricebookEntryHandler> _logger;
    public DeletePricebookEntryHandler(ApplicationDbContext context, ILogger<DeletePricebookEntryHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeletePricebookEntry request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.PricebookEntry>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        // Quote, order and opportunity lines cascade from PricebookEntry in the database,
        // so deleting a used entry would silently erase those lines.
        var inUse = await _context.Set<CRM.Models.QuoteLineItem>().AnyAsync(x => x.PricebookEntryId == request.Id, cancellationToken)
            || await _context.Set<CRM.Models.OrderLineItem>().AnyAsync(x => x.PricebookEntryId == request.Id, cancellationToken)
            || await _context.Set<CRM.Models.OpportunityProduct>().AnyAsync(x => x.PricebookEntryId == request.Id, cancellationToken);
        if (inUse)
            throw new BuildingBlocks.Exceptions.ConflictException("This Pricebook Entry is used on quotes, orders or opportunities and cannot be deleted. Deactivate it instead.");

        // The standard price goes last: while the product is in a custom price book, it keeps it.
        var isStandard = await _context.Set<CRM.Models.PriceBook>().AnyAsync(x => x.Id == entry.PriceBookId && x.IsStandard, cancellationToken);
        if (isStandard && await _context.Set<CRM.Models.PricebookEntry>().AnyAsync(x => x.ProductId == entry.ProductId && x.Id != entry.Id
                && x.PriceBook != null && !x.PriceBook.IsStandard, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException("This product is in custom price books, so it keeps its standard price. Remove it from those first.");

        _context.Set<CRM.Models.PricebookEntry>().Remove(entry);
        return true;
    }
}
