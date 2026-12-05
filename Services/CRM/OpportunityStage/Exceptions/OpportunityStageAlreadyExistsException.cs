using BuildingBlocks.Exceptions;

namespace CRM.OpportunityStage.Exceptions
{
    public class OpportunityStageAlreadyExistsException : ServiceDomainException
    {
        public OpportunityStageAlreadyExistsException() : base("OpportunityStage Already Exists!")
        {
        }

        public OpportunityStageAlreadyExistsException(string message) : base(message)
        {
        }

        public OpportunityStageAlreadyExistsException(string message, Exception innerException) : base(message, innerException)
        {
        }
    }
}
