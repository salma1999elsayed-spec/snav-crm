using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record OpportunityContactRole : Aggregate<Guid>
    {
        public Guid OpportunityId { get; set; }
        public Guid ContactId { get; set; }
        public string Role { get; set; }
        public bool IsPrimary { get; set; } = false;

        public OpportunityContactRole(Guid opportunityId, Guid contactId, string role, bool isPrimary)
        {
            OpportunityId = opportunityId;
            ContactId = contactId;
            Role = role;
            IsPrimary = isPrimary;
        }

        [ForeignKey("OpportunityId")] 
        public virtual Opportunity? Opportunity { get; set; }
        [ForeignKey("ContactId")]
        public virtual Contact? Contact { get; set; }
    }
}