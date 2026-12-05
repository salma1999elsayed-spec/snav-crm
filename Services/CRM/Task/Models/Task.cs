using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;
namespace CRM.Models
{
    public record Task : Aggregate<Guid>
    {
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public string? AssignedTo { get; set; }
        public DateTime? DeliveryDate { get; set; }
        public Guid? TaskPriorityId { get; set; }
        public Guid? ActivityId { get; set; }
        public string? AttachedFile { get; set; }
        public string? AttachedFileName { get; set; }

        // NEW: independence from Activity + status tracking
        public string Status { get; set; } = "Not Started";
        public string? CallDisposition { get; set; }
        public DateTime? CompletedDateTime { get; set; }
        public Guid? LeadId { get; set; }
        public Guid? ContactId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        /// <summary>The case this task or call was logged on. Indexed, not a foreign key.</summary>
        public Guid? CaseId { get; set; }
        /// <summary>The contract this task or call is related to. Indexed, not a foreign key.</summary>
        public Guid? ContractId { get; set; }
        /// <summary>The conversation this task follows up on (a workflow's follow-up task). Indexed, not a foreign key.</summary>
        public Guid? ConversationId { get; set; }
        /// <summary>Set Reminder: when the assignee is notified, and how long before it is due that was.</summary>
        public DateTime? ReminderAt { get; set; }
        public int? ReminderMinutesBefore { get; set; }
        /// <summary>When the reminder went out; a changed reminder goes out again.</summary>
        public DateTime? ReminderSentAt { get; set; }
        /// <summary>
        /// The task, call, meeting or email this one follows up on, so a customer interaction reads
        /// as one thread. Any of the three tables; indexed, not a foreign key.
        /// </summary>
        public Guid? ParentTaskId { get; set; }

        public virtual Activity? Activity { get; set; }
        public virtual ICollection<Mail> Mail { get; set; } = new List<Mail>();
        public virtual ICollection<TaskComment> TaskComments { get; set; } = new List<TaskComment>();
        [ForeignKey("TaskPriorityId")]
        public virtual TaskPriority? TaskPriority { get; set; }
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