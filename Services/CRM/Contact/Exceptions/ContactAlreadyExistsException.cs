using BuildingBlocks.Exceptions;

namespace CRM.Contact.Exceptions
{
    public class ContactAlreadyExistsException : ServiceDomainException
    {
        public ContactAlreadyExistsException() : base("Contact Already Exists!")
        {
        }

        public ContactAlreadyExistsException(string message) : base(message)
        {
        }

        public ContactAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
