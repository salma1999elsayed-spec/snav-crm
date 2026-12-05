using BuildingBlocks.Exceptions;

namespace CRM.AccountType.Exceptions
{
    public class AccountTypeAlreadyExistsException : ServiceDomainException
    {
        public AccountTypeAlreadyExistsException() : base("AccountType Already Exists!")
        {
        }

        public AccountTypeAlreadyExistsException(string message) : base(message)
        {
        }

        public AccountTypeAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
