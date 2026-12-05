using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Opportunity;

/// <summary>The price book an opportunity sells from, checked on create and on a change.</summary>
public static class OpportunityPriceBook
{
    /// <summary>
    /// Refuses a price book that is not there or is inactive, with a message (400), rather than a foreign key
    /// failure on the save (500). None is allowed: a deal does not need one until it has products.
    /// </summary>
    public static async System.Threading.Tasks.Task EnsureUsableAsync(ApplicationDbContext context, Guid? priceBookId, CancellationToken cancellationToken)
    {
        if (priceBookId is not { } id || id == Guid.Empty) { return; }
        var book = await context.Set<CRM.Models.PriceBook>()
            .Where(b => b.Id == id).Select(b => new { b.IsActive }).FirstOrDefaultAsync(cancellationToken);
        if (book is null)
        {
            throw new BuildingBlocks.Exceptions.ValidationException("The price book for this opportunity was not found.");
        }
        if (!book.IsActive)
        {
            throw new BuildingBlocks.Exceptions.ValidationException("The price book is inactive: choose an active price book.");
        }
    }
}
