using BuildingBlocks.Core.Model;


namespace CRM.Models
{

    public record ActivityPriority : Aggregate<Guid>
    {

           

        public string? Code { get; set; }=string.Empty;

        public string? Description { get; set; } = string.Empty;

        public string? ArabicDescription { get; set; } = string.Empty;

        public ActivityPriority(string? code, string? description, string? arabicDescription)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
        }

        public virtual ICollection<Activity> Activities { get; set; } = new List<Activity>();

    }

}