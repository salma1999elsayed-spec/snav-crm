// CRM/OrderLineItem/OrderLineItemResult.cs
namespace CRM.OrderLineItem
{
    public record OrderLineItemResult(Guid Id, Guid OrderId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice,
        CRM.QuoteLineItem.PricebookEntryRes? PricebookEntry = null);
}
