using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record QuoteLineItem : Aggregate<Guid>
    {
        public Guid QuoteId { get; set; }
        public Guid PricebookEntryId { get; set; }
        public decimal Quantity { get; set; } = 1;
        public decimal UnitPrice { get; set; }
        public decimal Discount { get; set; } = 0;
        public decimal TotalPrice { get; set; }

        public QuoteLineItem(Guid quoteId, Guid pricebookEntryId, decimal quantity, decimal unitPrice, decimal discount)
        {
            QuoteId = quoteId;
            PricebookEntryId = pricebookEntryId;
            Quantity = quantity;
            UnitPrice = unitPrice;
            Discount = discount;
            TotalPrice = quantity * unitPrice * (1 - discount / 100);
        }

        [ForeignKey("QuoteId")]
        public virtual CRM.Models.Quote? Quote { get; set; }
        [ForeignKey("PricebookEntryId")]
        public virtual CRM.Models.PricebookEntry? PricebookEntry { get; set; }
    }
}