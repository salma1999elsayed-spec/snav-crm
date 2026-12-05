// CRM/PricebookEntry/StandardPrice.cs
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.PricebookEntry
{
    /// <summary>
    /// A product's standard price is its entry in the Standard Price Book. Entries in other books
    /// marked UseStandardPrice follow it.
    /// </summary>
    public static class StandardPrice
    {
        /// <summary>The product's price in the Standard Price Book, or null when it has none.</summary>
        public static async Task<decimal?> ForProductAsync(ApplicationDbContext context, Guid productId, CancellationToken ct) =>
            await context.Set<CRM.Models.PricebookEntry>()
                .Where(x => x.ProductId == productId && x.PriceBook != null && x.PriceBook.IsStandard)
                .Select(x => (decimal?)x.ListPrice)
                .FirstOrDefaultAsync(ct);

        /// <summary>After a standard price changes, moves every entry that inherits it to the new price.</summary>
        public static async System.Threading.Tasks.Task CascadeAsync(ApplicationDbContext context, Guid productId, decimal price, CancellationToken ct)
        {
            var inheriting = await context.Set<CRM.Models.PricebookEntry>()
                .Where(x => x.ProductId == productId && x.UseStandardPrice && x.PriceBook != null && !x.PriceBook.IsStandard)
                .ToListAsync(ct);
            inheriting.ForEach(x => x.ListPrice = price);
        }
    }
}
