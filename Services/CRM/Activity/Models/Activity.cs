using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;
namespace CRM.Models
{
    public record Activity : Aggregate<Guid>
    {

        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public Guid? ActivityTypeId { get; set; }
        public Guid? ActivityStateId { get; set; }
        public Guid? ActivityPriorityId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        /// <summary>
        /// The task, call, meeting or email this one follows up on, so a customer interaction reads
        /// as one thread. Any of the three tables; indexed, not a foreign key.
        /// </summary>
        public Guid? ParentTaskId { get; set; }
        /// <summary>
        /// Who the meeting is with: a contact or a lead. On the meeting itself, so
        /// their meetings are found without the attendee tables. Indexed, not a foreign key: deleting
        /// a lead does not have to touch its meetings, and ContactDeletion lets go of a contact's.
        /// </summary>
        public Guid? ContactId { get; set; }
        public Guid? LeadId { get; set; }
        /// <summary>Where it takes place: a room, an address or a meeting link.</summary>
        public string? Location { get; set; }
        /// <summary>The contract or case the meeting is related to. Indexed, not foreign keys.</summary>
        public Guid? ContractId { get; set; }
        public Guid? CaseId { get; set; }
        /// <summary>Set Reminder: when the organiser is notified, and how long before the start that was.</summary>
        public DateTime? ReminderAt { get; set; }
        public int? ReminderMinutesBefore { get; set; }
        /// <summary>When the reminder went out; a changed reminder goes out again.</summary>
        public DateTime? ReminderSentAt { get; set; }
        public DateTime? StartDateTime { get; set; }
        public DateTime? EndDateTime { get; set; }
        public bool? AllDay { get; set; }
        public string? Subject { get; set; }
        public string? Agenda { get; set; }
        public string? Summary { get; set; }
        public string? Result { get; set; }
        public string? Interest { get; set; }
        public string? NextSteps { get; set; }
        public Activity(string? code, string? description, string? arabicDescription, Guid? activityTypeId, Guid? activityStateId, Guid? activityPriorityId, Guid? accountId, DateTime? startDateTime, DateTime? endDateTime, bool? allDay, string? subject, string? agenda, string? summary, string? result, string? interest, string? nextSteps, DateTime? nextIntermediateDate, string? actionPoints, string? attachedFile, string? attachedFileName)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
            ActivityTypeId = activityTypeId;
            ActivityStateId = activityStateId;
            ActivityPriorityId = activityPriorityId;
            AccountId = accountId;
            StartDateTime = startDateTime;
            EndDateTime = endDateTime;
            AllDay = allDay;
            Subject = subject;
            Agenda = agenda;
            Summary = summary;
            Result = result;
            Interest = interest;
            NextSteps = nextSteps;
            NextIntermediateDate = nextIntermediateDate;
            ActionPoints = actionPoints;
            AttachedFile = attachedFile;
            AttachedFileName = attachedFileName;
        }
        public DateTime? NextIntermediateDate { get; set; }
        public string? ActionPoints { get; set; }
        public string? AttachedFile { get; set; }
        public string? AttachedFileName { get; set; }
        public virtual ICollection<ActivityContactAttendee> ActivityContactAttendees { get; set; } = new List<ActivityContactAttendee>();
        public virtual ICollection<ActivityEmployeeAttendee> ActivityEmployeeAttendees { get; set; } = new List<ActivityEmployeeAttendee>();
        public virtual ICollection<CRM.Models.Task> Tasks { get; set; } = new List<CRM.Models.Task>();
        [ForeignKey("ActivityPriorityId")]
        public virtual ActivityPriority? ActivityPriority { get; set; }
        [ForeignKey("ActivityStateId")]
        public virtual ActivityState? ActivityState { get; set; }
        [ForeignKey("ActivityTypeId")]
        public virtual ActivityType? ActivityType { get; set; }
        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }

    }
}