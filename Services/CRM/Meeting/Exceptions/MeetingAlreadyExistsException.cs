

using BuildingBlocks.Exceptions;

namespace CRM.Meeting.Exceptions
{
    public class MeetingAlreadyExistsException : ServiceDomainException
    {
        public MeetingAlreadyExistsException() : base(" Meeting Record Already Exists!") { }
        public MeetingAlreadyExistsException(string message) : base(message) { }
        public MeetingAlreadyExistsException(string message, Exception innerException) : base(message, innerException) { }

    }
}



    