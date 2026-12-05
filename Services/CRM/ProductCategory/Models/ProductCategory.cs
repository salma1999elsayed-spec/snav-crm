using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    /// <summary>A product placed in a category ("Add to Category"). A product can sit in several.</summary>
    public record ProductCategory : Aggregate<Guid>
    {
        public Guid ProductId { get; set; }
        public Guid CategoryId { get; set; }

        public ProductCategory(Guid productId, Guid categoryId)
        {
            ProductId = productId;
            CategoryId = categoryId;
        }

        [ForeignKey("ProductId")]
        public virtual CRM.Models.Product? Product { get; set; }
        [ForeignKey("CategoryId")]
        public virtual CRM.Models.Category? Category { get; set; }
    }
}
