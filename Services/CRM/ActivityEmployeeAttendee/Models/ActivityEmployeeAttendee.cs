using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{

    public record ActivityEmployeeAttendee : Aggregate<Guid>
	{

		public Guid? ActivityId { get; set; }
		//public Guid? UserId { get; set; }
		////public Guid? CreatedBy { get; set; }
		//public Guid? LastModifiedBy { get; set; }
        [ForeignKey("ActivityId")]
        public virtual Activity? Activity { get; set; }
		//public virtual User? User { get; set; }
	}

}