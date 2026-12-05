using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    // A copy of an order line at the time of invoicing. Product name and code are stored on the
    // line so a later product rename does not change an issued invoice.
    public record InvoiceLineItem : Aggregate<Guid>
    {
        public Guid InvoiceId { get; set; }
        public Guid? ProductId { get; set; }
        public string ProductName { get; set; }
        public string? ProductCode { get; set; }
        public decimal Quantity { get; set; }
        public decimal UnitPrice { get; set; }
        public decimal Discount { get; set; }
        public decimal TotalPrice { get; set; }

        public InvoiceLineItem(Guid invoiceId, Guid? productId, string productName, string? productCode,
            decimal quantity, decimal unitPrice, decimal discount, decimal totalPrice)
        {
            InvoiceId = invoiceId;
            ProductId = productId;
            ProductName = productName;
            ProductCode = productCode;
            Quantity = quantity;
            UnitPrice = unitPrice;
            Discount = discount;
            TotalPrice = totalPrice;
        }

        [ForeignKey("InvoiceId")]
        public virtual CRM.Models.Invoice? Invoice { get; set; }
    }
}
