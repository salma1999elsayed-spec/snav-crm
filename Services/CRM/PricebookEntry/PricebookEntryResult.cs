namespace CRM.PricebookEntry
{
    public record PricebookEntryResult(Guid Id, Guid PriceBookId, Guid ProductId, decimal ListPrice, bool IsActive, ProductRes? Product, bool UseStandardPrice = false);
    public record ProductRes(string? Code, string Name, string? ProductFamily);
}