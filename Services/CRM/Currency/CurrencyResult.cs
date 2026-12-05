// CRM/Currency/CurrencyResult.cs
namespace CRM.Currency
{
    public record CurrencyResult(Guid Id, string Code, string Name, string? Symbol, decimal ExchangeRate, bool IsCorporate, bool IsActive);
}