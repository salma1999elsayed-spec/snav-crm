// CRM/Currency/Exceptions/CurrencyAlreadyExistsException.cs
namespace CRM.Currency.Exceptions
{
    public class CurrencyAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public CurrencyAlreadyExistsException() : base("Currency Code already exists!") { }
    }
}