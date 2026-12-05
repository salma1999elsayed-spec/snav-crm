// CRM/Order/OrderResult.cs
namespace CRM.Order
{
    public record OrderResult(Guid Id, string OrderNumber, Guid AccountId, Guid? OpportunityId, Guid? ContractId, Guid? QuoteId,
        string Status, DateTime? OrderDate, decimal? TotalAmount,
        bool FromErp = false, string? ErpId = null, string? ErpStatus = null, string? CurrencyCode = null, Guid? PriceBookId = null,
        string? AccountName = null, string? OpportunityName = null, string? QuoteNumber = null, bool Invoiced = false, DateTime? CreatedAt = null);
}
