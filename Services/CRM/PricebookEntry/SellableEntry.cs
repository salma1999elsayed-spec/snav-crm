using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.PricebookEntry
{
    /// <summary>
    /// What a price book entry needs before it goes on an opportunity, a quote or an order:
    /// the entry, its product and its price book are all active, and the price book is in
    /// the deal's currency (when both name one). An inactive product or price book stays on the lines
    /// it is already on; it is only no longer offered for new ones.
    /// </summary>
    public static class SellableEntry
    {
        /// <summary>Refuses (400) an entry that may not be sold on this deal. Returns the entry.</summary>
        public static async System.Threading.Tasks.Task<CRM.Models.PricebookEntry> EnsureAsync(ApplicationDbContext context, Guid entryId,
            Guid? opportunityId, CancellationToken cancellationToken)
        {
            var entry = await context.Set<CRM.Models.PricebookEntry>()
                .Include(e => e.Product)
                .Include(e => e.PriceBook)
                .FirstOrDefaultAsync(e => e.Id == entryId, cancellationToken)
                ?? throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Pricebook Entry with this Id ({entryId})");

            var product = entry.Product?.Name ?? "This product";
            var book = entry.PriceBook?.Name ?? "its price book";
            if (entry.Product is { IsActive: false })
                throw new BuildingBlocks.Exceptions.ValidationException($"{product} is inactive, so it cannot be added. Activate it first.");
            if (entry.PriceBook is { IsActive: false })
                throw new BuildingBlocks.Exceptions.ValidationException($"The price book {book} is inactive, so its products cannot be added.");
            if (!entry.IsActive)
                throw new BuildingBlocks.Exceptions.ValidationException($"{product} is inactive in {book}, so it cannot be added.");
            // A product is sellable only with a standard price (an active entry in the
            // Standard Price Book). Without one it is "Not priced", whatever a custom book lists it at.
            var priced = entry.PriceBook is { IsStandard: true }
                || await context.Set<CRM.Models.PricebookEntry>().AnyAsync(e => e.ProductId == entry.ProductId && e.IsActive
                    && e.PriceBook != null && e.PriceBook.IsStandard, cancellationToken);
            if (!priced)
                throw new BuildingBlocks.Exceptions.ValidationException($"{product} has no standard price (Not priced), so it cannot be sold. Give it a price in the Standard Price Book first.");

            if (opportunityId.HasValue && opportunityId.Value != Guid.Empty)
            {
                var id = opportunityId.Value;
                var dealCurrency = await context.Set<CRM.Models.Opportunity>().AsNoTracking()
                    .Where(o => o.Id == id).Select(o => o.CurrencyId).FirstOrDefaultAsync(cancellationToken);
                var bookCurrency = entry.PriceBook?.Currency;
                if (!string.IsNullOrWhiteSpace(dealCurrency) && !string.IsNullOrWhiteSpace(bookCurrency)
                    && !string.Equals(dealCurrency.Trim(), bookCurrency.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    throw new BuildingBlocks.Exceptions.ValidationException(
                        $"The price book {book} is in {bookCurrency.Trim().ToUpperInvariant()} and the opportunity in {dealCurrency.Trim().ToUpperInvariant()}: choose a price book in the opportunity's currency.");
                }
            }
            return entry;
        }

        /// <summary>
        /// Whether a custom price book may inherit the standard price: only in the Standard Price
        /// Book's currency (a USD standard price is no EUR list price). Either side naming none is allowed.
        /// </summary>
        public static async System.Threading.Tasks.Task<bool> SameCurrencyAsStandardAsync(ApplicationDbContext context, string? bookCurrency,
            CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(bookCurrency)) return true;
            var standard = await context.Set<CRM.Models.PriceBook>().AsNoTracking()
                .Where(b => b.IsStandard).Select(b => b.Currency).FirstOrDefaultAsync(cancellationToken);
            return string.IsNullOrWhiteSpace(standard)
                || string.Equals(standard.Trim(), bookCurrency.Trim(), StringComparison.OrdinalIgnoreCase);
        }
    }
}
