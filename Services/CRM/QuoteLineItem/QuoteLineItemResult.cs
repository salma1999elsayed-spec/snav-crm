// CRM/QuoteLineItem/QuoteLineItemResult.cs
namespace CRM.QuoteLineItem
{
    public record QuoteLineItemResult(Guid Id, Guid QuoteId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice, PricebookEntryRes? PricebookEntry);
    public record PricebookEntryRes(decimal ListPrice, ProductRes? Product);
    public record ProductRes(string? Code, string Name);
}