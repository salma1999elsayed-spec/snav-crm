using BuildingBlocks.Exceptions;

namespace CRM.ActivityPriority.Exceptions
{
    public class ActivityPriorityAlreadyExistsException : ServiceDomainException
    {
        public ActivityPriorityAlreadyExistsException() : base("ActivityPriority Already Exists!")
        {
        }

        public ActivityPriorityAlreadyExistsException(string message) : base(message)
        {
        }

        public ActivityPriorityAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
