using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{

    public record ActivityContactAttendee : Aggregate<Guid>
	{

		public Guid? ActivityId { get; set; }

		public Guid? ContactId { get; set; }


        [ForeignKey("ActivityId")]

        public virtual Activity? Activity { get; set; }
        [ForeignKey("ContactId")]

        public virtual Contact? Contact { get; set; }
	}

}