using BuildingBlocks.Core.Model;



namespace CRM.Models
{

    public record Sector : Aggregate<Guid>
	{
		//

		public string? Code { get; set; }

		public string? Description { get; set; }

		public string? ArabicDescription { get; set; }

        public Sector(string? code, string? description, string? arabicDescription)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
        }

        public virtual ICollection<Account> Accounts { get; set; } = new List<Account>();

        public virtual ICollection<Opportunity> Opportunities { get; set; } = new List<Opportunity>();


    }

}
