using BuildingBlocks.Exceptions;

namespace CRM.OpportunityType.Exceptions
{
    public class OpportunityTypeAlreadyExistsException : ServiceDomainException
    {
        public OpportunityTypeAlreadyExistsException() : base("OpportunityType Already Exists!")
        {
        }

        public OpportunityTypeAlreadyExistsException(string message) : base(message)
        {
        }

        public OpportunityTypeAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
