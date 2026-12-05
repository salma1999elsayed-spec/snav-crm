using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record PriceBook : Aggregate<Guid>
    {
        public string? Code { get; set; }
        /// <summary>Id of the matching record in the ERP; set by the ERP sync.</summary>
        public string? ErpId { get; set; }
        public string Name { get; set; }
        public string? Currency { get; set; }
        public bool IsActive { get; set; } = true;
        public bool IsStandard { get; set; } = false;
        public string? Description { get; set; }
        /// <summary>When the book starts and stops applying. Both optional; ValidTo is never before ValidFrom.</summary>
        public DateTime? ValidFrom { get; set; }
        public DateTime? ValidTo { get; set; }

        public PriceBook(string? code, string name, string? currency, bool isActive, bool isStandard)
        {
            Code = code;
            Name = name;
            Currency = currency;
            IsActive = isActive;
            IsStandard = isStandard;
        }

        public virtual ICollection<CRM.Models.PricebookEntry> PricebookEntries { get; set; } = new List<CRM.Models.PricebookEntry>();
    }
}