using BuildingBlocks.Exceptions;

namespace CRM.Activity.Exceptions
{
    public class ActivityAlreadyExistsException : ServiceDomainException
    {
        public ActivityAlreadyExistsException() : base("Activity Already Exists!")
        {
        }

        public ActivityAlreadyExistsException(string message) : base(message)
        {
        }

        public ActivityAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
