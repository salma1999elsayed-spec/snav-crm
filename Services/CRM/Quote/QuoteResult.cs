// CRM/Quote/QuoteResult.cs
namespace CRM.Quote
{
    public record QuoteResult(Guid Id, string Name, Guid? OpportunityId, string Status, bool IsSynced, DateTime? ExpirationDate, string? Description,
        string? WarehouseErpId = null, string? WarehouseCode = null, string? ErpId = null, string? ErpNo = null, DateTime? SentToErpAt = null,
        Guid? AccountId = null, Guid? PriceBookId = null, string? CurrencyCode = null, string? ErpStatus = null, bool FromErp = false,
        string? AccountName = null, decimal GrandTotal = 0, string? OpportunityName = null,
        // When the quote was created (the entity's CreatedAt); sent as QuoteResponse.created_at.
        DateTime? CreatedAt = null);
}
