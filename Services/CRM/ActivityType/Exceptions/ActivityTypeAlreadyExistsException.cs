using BuildingBlocks.Exceptions;

namespace CRM.ActivityType.Exceptions
{
    public class ActivityTypeAlreadyExistsException : ServiceDomainException
    {
        public ActivityTypeAlreadyExistsException() : base("ActivityType Already Exists!")
        {
        }

        public ActivityTypeAlreadyExistsException(string message) : base(message)
        {
        }

        public ActivityTypeAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
