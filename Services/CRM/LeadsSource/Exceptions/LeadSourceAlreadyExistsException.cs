using BuildingBlocks.Exceptions;

namespace CRM.LeadsSource.Exceptions
{
    public class LeadSourceAlreadyExistsException : ServiceDomainException
    {
        public LeadSourceAlreadyExistsException() : base("LeadSource Already Exists!")
        {
        }

        public LeadSourceAlreadyExistsException(string message) : base(message)
        {
        }

        public LeadSourceAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
