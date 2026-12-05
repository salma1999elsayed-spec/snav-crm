using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record PricebookEntry : Aggregate<Guid>
    {
        public Guid PriceBookId { get; set; }
        public Guid ProductId { get; set; }
        public decimal ListPrice { get; set; }
        public bool IsActive { get; set; } = true;
        /// <summary>The list price follows the product's Standard Price Book price.</summary>
        public bool UseStandardPrice { get; set; }

        public PricebookEntry(Guid priceBookId, Guid productId, decimal listPrice, bool isActive)
        {
            PriceBookId = priceBookId;
            ProductId = productId;
            ListPrice = listPrice;
            IsActive = isActive;
        }
        [ForeignKey("PriceBookId")]
        public virtual CRM.Models.PriceBook? PriceBook { get; set; }
        [ForeignKey("ProductId")]
        public virtual CRM.Models.Product? Product { get; set; }
    }
}