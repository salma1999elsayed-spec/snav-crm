using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record CampaignMember : Aggregate<Guid>
    {
        public Guid CampaignId { get; set; }
        public Guid? LeadId { get; set; }
        public Guid? ContactId { get; set; }
        public string Status { get; set; } = "Sent";

        public CampaignMember(Guid campaignId, Guid? leadId, Guid? contactId, string status)
        {
            CampaignId = campaignId;
            LeadId = leadId;
            ContactId = contactId;
            Status = status;
        }

        [ForeignKey("CampaignId")]
        public virtual CRM.Models.Campaign? Campaign { get; set; }
        [ForeignKey("LeadId")]
        public virtual Lead? Lead { get; set; }
        [ForeignKey("ContactId")]
        public virtual Contact? Contact { get; set; }
    }
}