using BuildingBlocks.Exceptions;

namespace CRM.ActivityContactAttendee.Exceptions
{
    public class ActivityContactAttendeeAlreadyExistsException : ServiceDomainException
    {
        public ActivityContactAttendeeAlreadyExistsException() : base("ActivityContactAttendee Already Exists!")
        {
        }

        public ActivityContactAttendeeAlreadyExistsException(string message) : base(message)
        {
        }

        public ActivityContactAttendeeAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
