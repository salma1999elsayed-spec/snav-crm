using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record OpportunityProduct : Aggregate<Guid>
    {
        public Guid OpportunityId { get; set; }
        public Guid PricebookEntryId { get; set; }
        public decimal Quantity { get; set; } = 1;
        public decimal UnitPrice { get; set; }
        public decimal Discount { get; set; } = 0;
        public decimal TotalPrice { get; set; }
        public string? Description { get; set; }

        public OpportunityProduct(Guid opportunityId, Guid pricebookEntryId, decimal quantity, decimal unitPrice, decimal discount, string? description)
        {
            OpportunityId = opportunityId;
            PricebookEntryId = pricebookEntryId;
            Quantity = quantity;
            UnitPrice = unitPrice;
            Discount = discount;
            Description = description;
            TotalPrice = quantity * unitPrice * (1 - discount / 100);
        }

        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
        [ForeignKey("PricebookEntryId")]
        public virtual CRM.Models.PricebookEntry? PricebookEntry { get; set; }
    }
}