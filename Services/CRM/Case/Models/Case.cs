// CRM/Case/Models/Case.cs
using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Case : Aggregate<Guid>
    {
        public string Subject { get; set; }
        public string? Description { get; set; }
        public DateTime? SlaDueDate { get; set; }
        public bool IsEscalated { get; set; } = false;
        public string Priority { get; set; } = "Medium";
        public string Status { get; set; } = "New";
        public string? Origin { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? ContactId { get; set; }
        public string? OwnerId { get; set; }
        /// <summary>The queue the case waits in (one whose Supported Objects include "case"), or none.</summary>
        public Guid? QueueId { get; set; }

        public Case(string subject, string? description, string priority, string status, string? origin, Guid? accountId, Guid? contactId, string? ownerId)
        {
            Subject = subject;
            Description = description;
            Priority = priority;
            Status = status;
            Origin = origin;
            AccountId = accountId;
            ContactId = contactId;
            OwnerId = ownerId;
        }

        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("ContactId")]
        public virtual Contact? Contact { get; set; }
        [ForeignKey("QueueId")]
        public virtual Queue? Queue { get; set; }
    }
}