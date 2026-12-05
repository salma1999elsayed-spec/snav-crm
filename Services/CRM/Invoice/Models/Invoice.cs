using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    // Billed from an Activated or Fulfilled Order. Amount paid, balance due and payment status are
    // not stored: they are derived from Payments and DueDate on every read (see InvoiceCalculator).
    public record Invoice : Aggregate<Guid>
    {
        public string InvoiceNumber { get; set; }
        /// <summary>Null for an ERP invoice whose order CRM does not hold (a manual or POS invoice, say).</summary>
        public Guid? OrderId { get; set; }
        public Guid AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        public string? Currency { get; set; }
        public DateTime InvoiceDate { get; set; }
        public DateTime DueDate { get; set; }
        public decimal TotalAmount { get; set; }
        public string? Notes { get; set; }

        /// <summary>
        /// Set on a sales invoice pulled from the ERP (the ERP sync): read-only in CRM, numbered as the ERP
        /// numbers it, and paid as the ERP says (<see cref="ErpPaidAmount"/>) rather than by CRM payments.
        /// </summary>
        public bool FromErp { get; set; }
        public string? ErpId { get; set; }
        /// <summary>The state of the ERP invoice, as the ERP names it, and when the sync last read it.</summary>
        public string? ErpStatus { get; set; }
        public DateTime? ErpStatusAt { get; set; }
        public decimal? ErpPaidAmount { get; set; }

        public Invoice(string invoiceNumber, Guid? orderId, Guid accountId, Guid? opportunityId, string? currency,
            DateTime invoiceDate, DateTime dueDate, decimal totalAmount, string? notes)
        {
            InvoiceNumber = invoiceNumber;
            OrderId = orderId;
            AccountId = accountId;
            OpportunityId = opportunityId;
            Currency = currency;
            InvoiceDate = invoiceDate;
            DueDate = dueDate;
            TotalAmount = totalAmount;
            Notes = notes;
        }

        [ForeignKey("OrderId")]
        public virtual CRM.Models.Order? Order { get; set; }
        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        public virtual ICollection<CRM.Models.InvoiceLineItem> LineItems { get; set; } = new List<CRM.Models.InvoiceLineItem>();
        public virtual ICollection<CRM.Models.Payment> Payments { get; set; } = new List<CRM.Models.Payment>();
    }
}
