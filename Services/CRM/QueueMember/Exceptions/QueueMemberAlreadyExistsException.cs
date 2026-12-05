namespace CRM.QueueMember.Exceptions
{
    public class QueueMemberAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public QueueMemberAlreadyExistsException() : base("This user is already a member of this Queue!") { }
    }
}