using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{

    public record ActivityType : Aggregate<Guid>
	{
		 
		
		  
        public string? Code { get; set; }
		public string? Description { get; set; }
		public string? ArabicDescription { get; set; }

        public ActivityType(string? code, string? description, string? arabicDescription)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
        }

        public virtual ICollection<Activity> Activities { get; set; } = new List<Activity>();
    }

}