using App.Grpc.Protobuf.Common.v1.DTO;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Product
{
    /// <summary>
    /// The All Products list's filters that are no column of Product, applied in SQL (a tenant has
    /// tens of thousands of products, so no id list goes through the browser):
    /// <list type="bullet">
    /// <item><c>Priced</c> "true" / "false": with or without a standard price (an active entry in the Standard Price Book).</item>
    /// <item><c>CatalogId</c>: in any category of that catalog.</item>
    /// <item><c>CategoryId</c>: in that category or any category beneath it.</item>
    /// </list>
    /// The other filters are returned for ApplyCrmFilters.
    /// </summary>
    public static class ProductListFilters
    {
        public const string Priced = "Priced";
        public const string CatalogId = "CatalogId";
        public const string CategoryId = "CategoryId";

        public static async System.Threading.Tasks.Task<(IQueryable<CRM.Models.Product> Query, Dictionary<string, CommonPropFilterItemDto> Remaining)> ApplyAsync(
            ApplicationDbContext context, IQueryable<CRM.Models.Product> query,
            IDictionary<string, CommonPropFilterItemDto>? filters, CancellationToken cancellationToken)
        {
            var rest = new Dictionary<string, CommonPropFilterItemDto>();
            string? priced = null, catalogId = null, categoryId = null;
            foreach (var (key, filter) in filters ?? new Dictionary<string, CommonPropFilterItemDto>())
            {
                var value = filter?.Value?.Trim();
                if (key.Equals(Priced, StringComparison.OrdinalIgnoreCase)) priced = value;
                else if (key.Equals(CatalogId, StringComparison.OrdinalIgnoreCase)) catalogId = value;
                else if (key.Equals(CategoryId, StringComparison.OrdinalIgnoreCase)) categoryId = value;
                else rest[key] = filter!;
            }

            if (bool.TryParse(priced, out var wantPriced))
            {
                var entries = context.Set<CRM.Models.PricebookEntry>();
                query = wantPriced
                    ? query.Where(p => entries.Any(e => e.ProductId == p.Id && e.IsActive && e.PriceBook != null && e.PriceBook.IsStandard))
                    : query.Where(p => !entries.Any(e => e.ProductId == p.Id && e.IsActive && e.PriceBook != null && e.PriceBook.IsStandard));
            }

            List<Guid>? categoryIds = null;
            if (Guid.TryParse(categoryId, out var category))
            {
                // The category and its whole subtree (categories are few; the tree is walked in memory).
                var tree = await context.Set<CRM.Models.Category>().AsNoTracking()
                    .Select(c => new { c.Id, c.ParentCategoryId }).ToListAsync(cancellationToken);
                var ids = new HashSet<Guid> { category };
                bool grew;
                do
                {
                    grew = false;
                    foreach (var c in tree)
                        if (c.ParentCategoryId is Guid parent && ids.Contains(parent) && ids.Add(c.Id)) grew = true;
                } while (grew);
                categoryIds = ids.ToList();
            }
            else if (Guid.TryParse(catalogId, out var catalog))
            {
                categoryIds = await context.Set<CRM.Models.Category>().AsNoTracking()
                    .Where(c => c.CatalogId == catalog).Select(c => c.Id).ToListAsync(cancellationToken);
            }
            if (categoryIds is not null)
            {
                var links = context.Set<CRM.Models.ProductCategory>();
                query = query.Where(p => links.Any(l => l.ProductId == p.Id && categoryIds.Contains(l.CategoryId)));
            }
            return (query, rest);
        }
    }
}
