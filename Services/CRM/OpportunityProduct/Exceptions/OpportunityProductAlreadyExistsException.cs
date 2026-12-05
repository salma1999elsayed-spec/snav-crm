namespace CRM.OpportunityProduct.Exceptions
{
    public class OpportunityProductAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public OpportunityProductAlreadyExistsException() : base("OpportunityProduct Id already exists!") { }
    }
}