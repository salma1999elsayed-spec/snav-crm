

using BuildingBlocks.Exceptions;

namespace CRM.SendEmail.Exceptions
{
    public class SendEmailAlreadyExistsException : ServiceDomainException
    {
        public SendEmailAlreadyExistsException() : base(" SendEmail Record Already Exists!") { }
        public SendEmailAlreadyExistsException(string message) : base(message) { }
        public SendEmailAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }

    }
}



    