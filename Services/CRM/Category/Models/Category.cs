using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    /// <summary>
    /// A node in a catalog's category tree. A category without a parent is a top-level
    /// category of its catalog.
    /// </summary>
    public record Category : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string? Description { get; set; }
        public Guid CatalogId { get; set; }
        public Guid? ParentCategoryId { get; set; }
        public bool IsActive { get; set; } = true;
        /// <summary>Display priority among its siblings: lower first, then by name.</summary>
        public int SortOrder { get; set; }

        public Category(string name, string? description, Guid catalogId, Guid? parentCategoryId, bool isActive)
        {
            Name = name;
            Description = description;
            CatalogId = catalogId;
            ParentCategoryId = parentCategoryId;
            IsActive = isActive;
        }

        [ForeignKey("CatalogId")]
        public virtual CRM.Models.Catalog? Catalog { get; set; }
        [ForeignKey("ParentCategoryId")]
        public virtual CRM.Models.Category? ParentCategory { get; set; }
        public virtual ICollection<CRM.Models.Category> SubCategories { get; set; } = new List<CRM.Models.Category>();
        public virtual ICollection<CRM.Models.ProductCategory> ProductCategories { get; set; } = new List<CRM.Models.ProductCategory>();
    }
}
