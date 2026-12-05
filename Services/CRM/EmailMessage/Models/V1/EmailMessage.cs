using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record EmailMessage : Aggregate<Guid>
    {
        public string Subject { get; set; }
        public string? Body { get; set; }
        public string? FromAddress { get; set; }
        public string? ToAddress { get; set; }
        public string? CcAddress { get; set; }
        public string Status { get; set; } = "Sent";
        public DateTime? SentDateTime { get; set; }

        public Guid? LeadId { get; set; }
        public Guid? ContactId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        /// <summary>
        /// The task, call, meeting or email this one follows up on, so a customer interaction reads
        /// as one thread. Any of the three tables; indexed, not a foreign key.
        /// </summary>
        public Guid? ParentTaskId { get; set; }

        public EmailMessage(string subject, string? body, string? fromAddress, string? toAddress, string? ccAddress,
            string status, DateTime? sentDateTime, Guid? leadId, Guid? contactId, Guid? accountId, Guid? opportunityId)
        {
            Subject = subject;
            Body = body;
            FromAddress = fromAddress;
            ToAddress = toAddress;
            CcAddress = ccAddress;
            Status = status;
            SentDateTime = sentDateTime;
            LeadId = leadId;
            ContactId = contactId;
            AccountId = accountId;
            OpportunityId = opportunityId;
        }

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