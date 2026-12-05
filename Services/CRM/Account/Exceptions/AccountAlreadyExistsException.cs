using BuildingBlocks.Exceptions;

namespace CRM.Account.Exceptions
{
    public class AccountAlreadyExistsException : ServiceDomainException
    {
        public AccountAlreadyExistsException() : base("Account Already Exists!")
        {
        }

        public AccountAlreadyExistsException(string message) : base(message)
        {
        }

        public AccountAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
