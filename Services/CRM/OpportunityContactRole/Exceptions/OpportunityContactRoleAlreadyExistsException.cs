// CRM/OpportunityContactRole/Exceptions/OpportunityContactRoleAlreadyExistsException.cs
namespace CRM.OpportunityContactRole.Exceptions
{
    public class OpportunityContactRoleAlreadyExistsException : BuildingBlocks.Exceptions.ConflictException
    {
        public OpportunityContactRoleAlreadyExistsException() : base("This Contact already has a role on this Opportunity!") { }
    }
}