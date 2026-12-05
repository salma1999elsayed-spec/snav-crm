using BuildingBlocks.Core.Model;


namespace CRM.Models
{

    public record ActivityState : Aggregate<Guid>
	{

	 
		public string? Code { get; set; }
		public string? Description { get; set; }
		public string? ArabicDescription { get; set; }

        public ActivityState(string? code, string? description, string? arabicDescription)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
        }


        public virtual ICollection<Activity> Activities { get; set; } = new List<Activity>();
    }

}