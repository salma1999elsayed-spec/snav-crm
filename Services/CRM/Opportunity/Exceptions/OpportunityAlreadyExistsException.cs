using BuildingBlocks.Exceptions;

namespace CRM.Opportunity.Exceptions
{
    public class OpportunityAlreadyExistsException : ServiceDomainException
    {
        public OpportunityAlreadyExistsException() : base("Opportunity Already Exists!")
        {
        }

        public OpportunityAlreadyExistsException(string message) : base(message)
        {
        }

        public OpportunityAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
