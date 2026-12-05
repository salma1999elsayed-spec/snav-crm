// CRM/CampaignMember/CampaignMemberResult.cs
namespace CRM.CampaignMember
{
    public record CampaignMemberResult(Guid Id, Guid CampaignId, Guid? LeadId, Guid? ContactId, string Status, LeadRes? Lead, ContactRes? Contact,
        string? CampaignName = null, DateTime? CreatedAt = null, string? CreatedBy = null);
    public record LeadRes(string FirstName, string LastName, string Company);
    public record ContactRes(string? FirstName, string LastName);
}