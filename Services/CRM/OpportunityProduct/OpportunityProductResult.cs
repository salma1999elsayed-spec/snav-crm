namespace CRM.OpportunityProduct
{
    public record OpportunityProductResult(Guid Id, Guid OpportunityId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice, string? Description, PricebookEntryRes? PricebookEntry);
    public record PricebookEntryRes(decimal ListPrice, ProductRes? Product);
    public record ProductRes(string? Code, string Name, string? ProductFamily);
}