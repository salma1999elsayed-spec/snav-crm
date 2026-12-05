namespace CRM.Product
{
    public record ProductResult(Guid Id, string? Code, string Name, string? Description,
        string? ArabicDescription, string? ProductFamily, bool IsActive, string? Sku = null);
}