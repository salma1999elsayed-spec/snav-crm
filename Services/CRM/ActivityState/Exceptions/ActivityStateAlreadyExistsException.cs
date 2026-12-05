using BuildingBlocks.Exceptions;

namespace CRM.ActivityState.Exceptions
{
    public class ActivityStateAlreadyExistsException : ServiceDomainException
    {
        public ActivityStateAlreadyExistsException() : base("ActivityState Already Exists!")
        {
        }

        public ActivityStateAlreadyExistsException(string message) : base(message)
        {
        }

        public ActivityStateAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
