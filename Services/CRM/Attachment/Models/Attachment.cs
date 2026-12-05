using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Attachment : Aggregate<Guid>
    {
        public string FileName { get; set; }
        public string FileUrl { get; set; }
        public long? FileSize { get; set; }
        public string? ContentType { get; set; }
        public string? Description { get; set; }

        public Guid? LeadId { get; set; }
        public Guid? ContactId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        public Guid? ActivityId { get; set; }
        public Guid? CampaignId { get; set; }
        public Guid? CaseId { get; set; }

        /// <summary>The file itself when the server keeps it (at most 3 MB); FileUrl is then empty. Never listed, only downloaded.</summary>
        public byte[]? Content { get; set; }

        public Attachment(string fileName, string fileUrl, long? fileSize, string? contentType, string? description, Guid? leadId, Guid? contactId, Guid? accountId, Guid? opportunityId, Guid? activityId)
        {
            FileName = fileName;
            FileUrl = fileUrl;
            FileSize = fileSize;
            ContentType = contentType;
            Description = description;
            LeadId = leadId;
            ContactId = contactId;
            AccountId = accountId;
            OpportunityId = opportunityId;
            ActivityId = activityId;
        }

        [ForeignKey("LeadId")]
        public virtual Lead? Lead { get; set; }
        [ForeignKey("ContactId")]
        public virtual Contact? Contact { get; set; }
        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
        [ForeignKey("ActivityId")]
        public virtual Activity? Activity { get; set; }
    }
}