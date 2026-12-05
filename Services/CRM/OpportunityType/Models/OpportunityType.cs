using BuildingBlocks.Core.Model;



namespace CRM.Models
{

    public record OpportunityType : Aggregate<Guid>
	{

 

		public string? Code { get; set; }

		public string? Description { get; set; }

		public string? ArabicDescription { get; set; }


        public OpportunityType(string? code, string? description, string? arabicDescription)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
        }





        public virtual ICollection<Opportunity> Opportunities { get; set; } = new List<Opportunity>();
    }

}
