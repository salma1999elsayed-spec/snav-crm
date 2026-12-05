// CRM/EmailMessage/Exceptions/EmailMessageAlreadyExistsException.cs
namespace CRM.EmailMessage.Exceptions
{
    public class EmailMessageAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public EmailMessageAlreadyExistsException() : base("EmailMessage Id already exists!") { }
    }
}