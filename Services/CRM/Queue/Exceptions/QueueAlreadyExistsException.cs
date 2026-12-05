namespace CRM.Queue.Exceptions
{
    public class QueueAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public QueueAlreadyExistsException() : base("Queue Id already exists!") { }
    }
}