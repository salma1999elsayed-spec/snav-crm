// CRM/OpportunityContactRole/OpportunityContactRoleResult.cs
namespace CRM.OpportunityContactRole
{
    public record OpportunityContactRoleResult(Guid Id, Guid OpportunityId, Guid ContactId, string Role, bool IsPrimary, ContactRes? Contact);
    public record ContactRes(string? FirstName, string LastName);
}