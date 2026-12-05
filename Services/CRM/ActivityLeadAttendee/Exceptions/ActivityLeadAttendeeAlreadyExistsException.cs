using BuildingBlocks.Exceptions;
namespace CRM.ActivityLeadAttendee.Exceptions
{
    public class ActivityLeadAttendeeAlreadyExistsException : ServiceDomainException
    {
        public ActivityLeadAttendeeAlreadyExistsException() : base("ActivityLeadAttendee Already Exists!") { }
        public ActivityLeadAttendeeAlreadyExistsException(string message) : base(message) { }
        public ActivityLeadAttendeeAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }
    }
}