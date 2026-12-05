using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    // Money received against an Invoice.
    public record Payment : Aggregate<Guid>
    {
        public Guid InvoiceId { get; set; }
        public decimal Amount { get; set; }
        public DateTime PaymentDate { get; set; }
        public string Method { get; set; }
        public string? Reference { get; set; }

        public Payment(Guid invoiceId, decimal amount, DateTime paymentDate, string method, string? reference)
        {
            InvoiceId = invoiceId;
            Amount = amount;
            PaymentDate = paymentDate;
            Method = method;
            Reference = reference;
        }

        [ForeignKey("InvoiceId")]
        public virtual CRM.Models.Invoice? Invoice { get; set; }
    }
}
