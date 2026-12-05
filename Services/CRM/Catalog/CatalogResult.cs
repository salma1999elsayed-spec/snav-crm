// CRM/Catalog/CatalogResult.cs
namespace CRM.Catalog
{
    public record CatalogResult(Guid Id, string Name, string? Description, bool IsActive, int CategoryCount,
        int SortOrder = 0, DateTime? EffectiveStartDate = null, DateTime? EffectiveEndDate = null);
}
