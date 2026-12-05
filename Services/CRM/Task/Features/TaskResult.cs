using CRM.CRMConfig;
namespace CRM.Task.Features
{
    using BuildingBlocks.Core.Model;
    using CRM.Models;
    public record TaskResult : HasDocCode<Task>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public string? AssignedTo { get; set; }
        public DateTime? DeliveryDate { get; set; }
        public string? TaskPriorityId { get; set; }
        public string? ActivityId { get; set; }
        public string? AttachedFile { get; set; }
        public string? AttachedFileName { get; set; }
        public string Status { get; set; }
        public string? CallDisposition { get; set; }
        public DateTime? CompletedDateTime { get; set; }
        public string? LeadId { get; set; }
        public string? ContactId { get; set; }
        public string? AccountId { get; set; }
        public string? OpportunityId { get; set; }
        public string? CaseId { get; set; }
        public string? ContractId { get; set; }
        /// <summary>The conversation a workflow follow-up task is about.</summary>
        public string? ConversationId { get; set; }
        public DateTime? ReminderAt { get; set; }
        public int? ReminderMinutesBefore { get; set; }
        /// <summary>The task, call, meeting or email this one follows up on.</summary>
        public string? ParentTaskId { get; set; }
        /// <summary>Who logged it (user id).</summary>
        public string? CreatedBy { get; set; }
        /// <summary>When it was created, for lists that show the newest first.</summary>
        public DateTime? CreatedAt { get; set; }
        /// <summary>
        /// What the task is (task subtype): "Call" for a call (it carries a call result,
        /// logged or scheduled), "Task" otherwise.
        /// </summary>
        public string? TaskSubtype { get; set; }
        // Who and what it is about, by name, for the full record. Filled
        // by GetById only; lists leave them empty.
        public string? LeadName { get; set; }
        public string? ContactName { get; set; }
        public string? AccountName { get; set; }
        public string? OpportunityName { get; set; }
        /// <summary>The subject of the activity it follows up on (ParentTaskId), and what that one is: Call, Task, Event or Email.</summary>
        public string? ParentSubject { get; set; }
        public string? ParentType { get; set; }
        public AccountResponse? AssignedToNavigation { get; set; }
        public virtual Activityresponse? Activity { get; set; }
        public virtual TaskPriorityres? TaskPriority { get; set; }
    }
    public record AccountResponse
    {
        public string? FullName { get; set; }
    }
    public record TaskPriorityres
    {
        public string? Code { get; set; } = string.Empty;
        public string? Description { get; set; } = string.Empty;
        public string? ArabicDescription { get; set; } = string.Empty;
    }
    public record Activityresponse
    {
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public string? ActivityTypeId { get; set; }
        public string? ActivityStateId { get; set; }
    }
}