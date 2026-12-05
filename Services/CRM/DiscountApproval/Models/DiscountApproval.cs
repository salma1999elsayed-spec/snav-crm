// CRM/DiscountApproval/Models/DiscountApproval.cs
using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record DiscountApproval : Aggregate<Guid>
    {
        public Guid OpportunityId { get; set; }
        public string? RequestedBy { get; set; }
        public decimal DiscountPercent { get; set; }
        public string Status { get; set; } = "Pending";
        public string? ApproverId { get; set; }
        public string? Comments { get; set; }
        public DateTime? DecisionDate { get; set; }

        public DiscountApproval(Guid opportunityId, string? requestedBy, decimal discountPercent, string status)
        {
            OpportunityId = opportunityId;
            RequestedBy = requestedBy;
            DiscountPercent = discountPercent;
            Status = status;
        }

        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
    }
}