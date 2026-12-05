using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record Product : Aggregate<Guid>
    {
        public string? Code { get; set; }
        /// <summary>Id of the matching record in the ERP; set by the ERP sync.</summary>
        public string? ErpId { get; set; }
        public string Name { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public string? ProductFamily { get; set; }
        public bool IsActive { get; set; } = true;
        /// <summary>Product SKU. Optional and free text; Code stays the unique key.</summary>
        public string? Sku { get; set; }

        public Product(string? code, string name, string? description, string? arabicDescription, string? productFamily, bool isActive)
        {
            Code = code;
            Name = name;
            Description = description;
            ArabicDescription = arabicDescription;
            ProductFamily = productFamily;
            IsActive = isActive;
        }
        public virtual ICollection<CRM.Models.PricebookEntry> PricebookEntries { get; set; } = new List<CRM.Models.PricebookEntry>();
    }
}