using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    /// <summary>
    /// A named product catalogue. Every Category belongs to exactly one Catalog, and
    /// a category's parent must sit in the same one.
    /// </summary>
    public record Catalog : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string? Description { get; set; }
        public bool IsActive { get; set; } = true;
        /// <summary>Display priority: lower first, then by name.</summary>
        public int SortOrder { get; set; }
        /// <summary>Seasonal targeting: the catalog is in effect from this day (none = always).</summary>
        public DateTime? EffectiveStartDate { get; set; }
        /// <summary>Seasonal targeting: the catalog is in effect until this day (none = open-ended).</summary>
        public DateTime? EffectiveEndDate { get; set; }

        public Catalog(string name, string? description, bool isActive)
        {
            Name = name;
            Description = description;
            IsActive = isActive;
        }

        public virtual ICollection<CRM.Models.Category> Categories { get; set; } = new List<CRM.Models.Category>();
    }
}
