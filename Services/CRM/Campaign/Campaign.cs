using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Campaign : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string? CampaignType { get; set; }
        public string Status { get; set; } = "Planned";
        public DateTime? StartDate { get; set; }
        public DateTime? EndDate { get; set; }
        public string? Description { get; set; }
        public Guid? ParentCampaignId { get; set; }
        public decimal? BudgetedCost { get; set; }
        public decimal? ActualCost { get; set; }
        public decimal? ExpectedRevenue { get; set; }
        public int? NumSent { get; set; }
        public bool IsActive { get; set; } = true;

        public Campaign(string name, string? campaignType, string status, DateTime? startDate, DateTime? endDate, string? description,
            Guid? parentCampaignId, decimal? budgetedCost, decimal? actualCost, decimal? expectedRevenue, int? numSent, bool isActive)
        {
            Name = name;
            CampaignType = campaignType;
            Status = status;
            StartDate = startDate;
            EndDate = endDate;
            Description = description;
            ParentCampaignId = parentCampaignId;
            BudgetedCost = budgetedCost;
            ActualCost = actualCost;
            ExpectedRevenue = expectedRevenue;
            NumSent = numSent;
            IsActive = isActive;
        }

        [ForeignKey("ParentCampaignId")]
        public virtual CRM.Models.Campaign? ParentCampaign { get; set; }
        public virtual ICollection<CRM.Models.CampaignMember> CampaignMembers { get; set; } = new List<CRM.Models.CampaignMember>();
    }
}