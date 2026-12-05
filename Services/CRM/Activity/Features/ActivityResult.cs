


using CRM.CRMConfig;

namespace CRM.Activity.Features
{
    using BuildingBlocks.Core.Model;
    using CRM.Models;

    public record ActivityResult : HasDocCode<Activity>
    {
        public string Id { get; set; }

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }

        public string? ActivityTypeId { get; set; }

        public string? ActivityStateId { get; set; }

        public string? ActivityPriorityId { get; set; }

        public string? AccountId { get; set; }
        public string? OpportunityId { get; set; }
        /// <summary>The task, call, meeting or email this meeting follows up on.</summary>
        public string? ParentTaskId { get; set; }
        /// <summary>Who the meeting is with: a contact or a lead.</summary>
        public string? ContactId { get; set; }
        public string? LeadId { get; set; }
        public string? Location { get; set; }
        public string? ContractId { get; set; }
        public string? CaseId { get; set; }
        public DateTime? ReminderAt { get; set; }
        public int? ReminderMinutesBefore { get; set; }
        /// <summary>Who logged it (user id).</summary>
        public string? CreatedBy { get; set; }
        /// <summary>When it was created, for lists that show the newest first.</summary>
        public DateTime? CreatedAt { get; set; }

        public DateTime? StartDateTime { get; set; }

        public DateTime? EndDateTime { get; set; }

        public bool? AllDay { get; set; }

        public string? Subject { get; set; }

        public string? Agenda { get; set; }

        public string? Summary { get; set; }

        public string? Result { get; set; }

        public string? Interest { get; set; }

        public string? NextSteps { get; set; }

        public DateTime? NextIntermediateDate { get; set; }

        public string? ActionPoints { get; set; }

        public string? AttachedFile { get; set; }

        public string? AttachedFileName { get; set; }


        public   AccountResponse? Account { get; set; }
        public virtual ActivityPriorityres? ActivityPriority { get; set; }

        public virtual ActivityStateRes? ActivityState { get; set; }

        public virtual ActivityTyperesponse? ActivityType { get; set; }

    }


    public record AccountResponse  
    {

 

        public string? Id { get; set; }

        public string? Code { get; set; }
      

        public string? Description { get; set; }
    
        public string? ArabicDescription { get; set; }
    }


    public record ActivityPriorityres
    {

       public string? Id { get; set; }   

        public string? Code { get; set; } = string.Empty;

        public string? Description { get; set; } = string.Empty;

        public string? ArabicDescription { get; set; } = string.Empty;
    }

    public record ActivityStateRes  
    {

         public string? Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    
    }


    public record ActivityTyperesponse  
    {


        public string? Id { get; set; }

        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    
    
    }
    }








