// CRM/Campaign/CampaignResult.cs
namespace CRM.Campaign
{
    public record CampaignResult(Guid Id, string Name, string? CampaignType, string Status, DateTime? StartDate, DateTime? EndDate,
        string? Description, Guid? ParentCampaignId, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent, bool IsActive,
        // When it was created, for lists that show the newest first.
        DateTime? CreatedAt = null);
}