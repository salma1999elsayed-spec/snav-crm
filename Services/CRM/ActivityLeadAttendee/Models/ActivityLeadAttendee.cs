using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;
namespace CRM.Models
{
    public record ActivityLeadAttendee : Aggregate<Guid>
    {
        public Guid? ActivityId { get; set; }
        public Guid? LeadId { get; set; }

        [ForeignKey("ActivityId")]
        public virtual Activity? Activity { get; set; }
        [ForeignKey("LeadId")]
        public virtual Lead? Lead { get; set; }
    }
}