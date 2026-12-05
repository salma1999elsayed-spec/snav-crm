using BuildingBlocks.Exceptions;

namespace CRM.TaskComment.Exceptions
{
    public class TaskCommentAlreadyExistsException : ServiceDomainException
    {
        public TaskCommentAlreadyExistsException() : base("TaskComment Already Exists!")
        {
        }

        public TaskCommentAlreadyExistsException(string message) : base(message)
        {
        }

        public TaskCommentAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
