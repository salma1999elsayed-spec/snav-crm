using BuildingBlocks.Exceptions;

namespace CRM.Leads.Exceptions
{
    public class LeadAlreadyExistsException : ServiceDomainException
    {
        public LeadAlreadyExistsException() : base("Lead Already Exists!")
        {
        }

        public LeadAlreadyExistsException(string message) : base(message)
        {
        }

        public LeadAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
