// CRM/Category/CategoryResult.cs
using System.Linq.Expressions;

namespace CRM.Category
{
    public record CategoryResult(Guid Id, string Name, string? Description, Guid CatalogId, string? CatalogName,
        Guid? ParentCategoryId, string? ParentCategoryName, bool IsActive, int ProductCount, int SubCategoryCount,
        int SortOrder = 0)
    {
        /// <summary>Runs in SQL, so the names and counts cost no extra round trips.</summary>
        public static readonly Expression<Func<CRM.Models.Category, CategoryResult>> Projection = c => new CategoryResult(
            c.Id, c.Name, c.Description, c.CatalogId, c.Catalog != null ? c.Catalog.Name : null,
            c.ParentCategoryId, c.ParentCategory != null ? c.ParentCategory.Name : null, c.IsActive,
            c.ProductCategories.Count, c.SubCategories.Count, c.SortOrder);
    }
}
