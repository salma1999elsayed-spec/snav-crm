namespace CRM.Attachment.Exceptions
{
    public class AttachmentAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public AttachmentAlreadyExistsException() : base("Attachment Id already exists!") { }
    }
}