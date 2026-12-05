using BuildingBlocks.Exceptions;

namespace CRM.Task.Exceptions
{
    public class TaskAlreadyExistsException : ServiceDomainException
    {
        public TaskAlreadyExistsException() : base("Task Already Exists!")
        {
        }

        public TaskAlreadyExistsException(string message) : base(message)
        {
        }

        public TaskAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
