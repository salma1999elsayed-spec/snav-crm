using BuildingBlocks.Exceptions;

namespace CRM.Mail.Exceptions
{
    public class MailAlreadyExistsException : ServiceDomainException
    {
        public MailAlreadyExistsException() : base("Mail Already Exists!")
        {
        }

        public MailAlreadyExistsException(string message) : base(message)
        {
        }

        public MailAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
