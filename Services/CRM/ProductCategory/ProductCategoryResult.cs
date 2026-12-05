// CRM/ProductCategory/ProductCategoryResult.cs
namespace CRM.ProductCategory
{
    public record ProductCategoryResult(Guid Id, Guid ProductId, string? ProductName, Guid CategoryId, string? CategoryName,
        Guid? CatalogId, string? CatalogName);
}
