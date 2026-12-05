namespace CRM.AssignmentRule.Exceptions
{
    public class AssignmentRuleAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public AssignmentRuleAlreadyExistsException() : base("AssignmentRule Id already exists!") { }
    }
}