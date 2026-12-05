// CRM/Quote/Exceptions/QuoteAlreadyExistsException.cs
namespace CRM.Quote.Exceptions
{
    public class QuoteAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public QuoteAlreadyExistsException() : base("Quote Id already exists!") { }
    }
}