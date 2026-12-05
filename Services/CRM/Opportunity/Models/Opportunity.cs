using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;
namespace CRM.Models
{
    public record Opportunity : Aggregate<Guid>, CRM.Shared.IHasOwner
    {
        /// <summary>The user this record belongs to (see CRM.Shared.RecordVisibility); null = nobody (admins only).</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(250)]
        public string? OwnerId { get; set; }
        public string? Code { get; set; }
        public string? Name { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public DateTime? ExpectedCloseDate { get; set; }
        public string? Note { get; set; }
        public Guid? SectorId { get; set; }
        public string? AssignTo { get; set; }
        public string? CurrencyId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityStageId { get; set; }
        public Guid? OpportunityTypeId { get; set; }
        public string? ClosedLostCase { get; set; }
        public DateTime? ClosedDate { get; set; }
        /// <summary>The approval status. Left empty, it becomes the tenant's Open state on save (ApprovalStates.StampOpenState).</summary>
        public Guid? OpportunityStateId { get; set; }

        // New Phase 1 fields
        public decimal? Amount { get; set; }
        public int? Probability { get; set; }
        public string? ForecastCategory { get; set; }
        public string? LeadSource { get; set; }
        public string? NextStep { get; set; }
        /// <summary>The campaign the deal is attributed to (Primary Campaign Source), for campaign ROI.</summary>
        public Guid? PrimaryCampaignId { get; set; }
        /// <summary>The channel the deal came in on (CRM.Shared.SourceChannels); a converted lead's carries over.</summary>
        public string SourceChannel { get; set; } = CRM.Shared.SourceChannels.Unknown;

        public virtual Account? Account { get; set; }
        public virtual ICollection<OpportunityProduct> OpportunityProducts { get; set; } = new List<OpportunityProduct>();
        public virtual OpportunityStage? OpportunityStage { get; set; }

        public Guid? PriceBookId { get; set; }
        [ForeignKey("PriceBookId")]
        public virtual PriceBook? PriceBook { get; set; }
        public virtual OpportunityType? OpportunityType { get; set; }
        public virtual OpportunityState.Models.OpportunityState? OpportunityState { get; set; }
        public virtual Sector? Sector { get; set; }
        public bool IsConvertedFromLead { get; set; } = false;
    }
}