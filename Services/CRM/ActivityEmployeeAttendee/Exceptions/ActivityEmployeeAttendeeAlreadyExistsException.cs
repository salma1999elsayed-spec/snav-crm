using BuildingBlocks.Exceptions;

namespace CRM.ActivityEmployeeAttendee.Exceptions
{
    public class ActivityEmployeeAttendeeAlreadyExistsException : ServiceDomainException
    {
        public ActivityEmployeeAttendeeAlreadyExistsException() : base("ActivityEmployeeAttendee Already Exists!")
        {
        }

        public ActivityEmployeeAttendeeAlreadyExistsException(string message) : base(message)
        {
        }

        public ActivityEmployeeAttendeeAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
