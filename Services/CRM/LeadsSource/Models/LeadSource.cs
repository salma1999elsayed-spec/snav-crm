using BuildingBlocks.Core.Model;

namespace CRM.Models
{

    public record LeadSource : Aggregate<Guid>
    {

        

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }



        public LeadSource(string? code, string? description, string? arabicDescription)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
        }




        public virtual ICollection<Lead> Leads { get; set; } = new List<Lead>();

    }

}