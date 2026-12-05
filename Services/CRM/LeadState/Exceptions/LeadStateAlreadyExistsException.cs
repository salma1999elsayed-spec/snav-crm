using BuildingBlocks.Exceptions;

namespace CRM.LeadState.Exceptions
{
    public class LeadStateAlreadyExistsException : ServiceDomainException
    {
        public LeadStateAlreadyExistsException() : base("LeadState Already Exists!")
        {
        }

        public LeadStateAlreadyExistsException(string message) : base(message)
        {
        }

        public LeadStateAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
