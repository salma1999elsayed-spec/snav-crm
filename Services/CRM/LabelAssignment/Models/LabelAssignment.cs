using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record LabelAssignment : Aggregate<Guid>
    {
        public Guid LabelId { get; set; }
        public Guid? LeadId { get; set; }
        public Guid? ContactId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityId { get; set; }

        public LabelAssignment(Guid labelId, Guid? leadId, Guid? contactId, Guid? accountId, Guid? opportunityId)
        {
            LabelId = labelId;
            LeadId = leadId;
            ContactId = contactId;
            AccountId = accountId;
            OpportunityId = opportunityId;
        }

        [ForeignKey("LabelId")]
        public virtual CRM.Models.Label? Label { get; set; }
        [ForeignKey("LeadId")]
        public virtual Lead? Lead { get; set; }
        [ForeignKey("ContactId")]
        public virtual Contact? Contact { get; set; }
        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
    }
}