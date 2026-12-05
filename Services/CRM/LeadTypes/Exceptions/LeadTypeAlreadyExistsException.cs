using BuildingBlocks.Exceptions;

namespace CRM.LeadType.Exceptions
{
    public class LeadTypeAlreadyExistsException : ServiceDomainException
    {
        public LeadTypeAlreadyExistsException() : base("LeadType Already Exists!")
        {
        }

        public LeadTypeAlreadyExistsException(string message) : base(message)
        {
        }

        public LeadTypeAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
