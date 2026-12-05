using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{

    public record Mail : Aggregate<Guid>
    {
        //public decimal Id { get; set; }

        public Guid? TaskId { get; set; }

        public string? Subject { get; set; }

        public string? FromUserId { get; set; }

        public string? ToUserId { get; set; }

        public bool? IsAccepted { get; set; }

        public Guid? AcceptedBy { get; set; }

        public DateTime? AcceptDate { get; set; }

        public bool? IsFinished { get; set; }

        public Guid? FinishedBy { get; set; }

        public DateTime? FinishDate { get; set; }



        [ForeignKey("TaskId")]
        public virtual Task? Task { get; set; }

    }

}