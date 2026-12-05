


using CRM.CRMConfig;

namespace CRM.Mail.Features
{
    using BuildingBlocks.Core.Model;
    using CRM.Models;

    public record MailResult : HasDocCode<Mail>
    {
        public string Id { get; set; }


        public string? TaskId { get; set; }

        public string? Subject { get; set; }

        public string? FromUserId { get; set; }

        public string? ToUserId { get; set; }

        public bool? IsAccepted { get; set; }

        public string? AcceptedBy { get; set; }

        public DateTime? AcceptDate { get; set; }

        public bool? IsFinished { get; set; }

        public string? FinishedBy { get; set; }

        public DateTime? FinishDate { get; set; }

        public virtual Taskrespnes? Task { get; set; }



    }



    public record Taskrespnes
    {


        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }




        public virtual TaskPriorityresponese? TaskPriority { get; set; }


    }



    public record TaskPriorityresponese
    {


        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }
    }



}
