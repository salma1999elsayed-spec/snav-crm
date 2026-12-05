using BuildingBlocks.Exceptions;

namespace CRM.TaskPriority.Exceptions
{
    public class TaskPriorityAlreadyExistsException : ServiceDomainException
    {
        public TaskPriorityAlreadyExistsException() : base("TaskPriority Already Exists!")
        {
        }

        public TaskPriorityAlreadyExistsException(string message) : base(message)
        {
        }

        public TaskPriorityAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
