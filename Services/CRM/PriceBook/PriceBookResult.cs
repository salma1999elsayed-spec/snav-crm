namespace CRM.PriceBook
{
    public record PriceBookResult(Guid Id, string? Code, string Name, string? Currency, bool IsActive, bool IsStandard,
        string? Description = null, DateTime? ValidFrom = null, DateTime? ValidTo = null);
}
