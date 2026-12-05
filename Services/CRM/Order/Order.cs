using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Order : Aggregate<Guid>
    {
        public string OrderNumber { get; set; }
        public Guid AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        public Guid? ContractId { get; set; }
        public Guid? QuoteId { get; set; }
        public string Status { get; set; } = "Draft";
        public DateTime? OrderDate { get; set; }
        public decimal? TotalAmount { get; set; }

        /// <summary>
        /// Set on a sales order pulled from the ERP (the ERP sync): read-only in CRM, numbered as the ERP
        /// numbers it, its lines priced from <see cref="PriceBookId"/> in <see cref="CurrencyCode"/>.
        /// </summary>
        public bool FromErp { get; set; }
        public string? ErpId { get; set; }
        /// <summary>The state of the ERP sales order, as the ERP names it, and when the sync last read it.</summary>
        public string? ErpStatus { get; set; }
        public DateTime? ErpStatusAt { get; set; }
        /// <summary>Fingerprint of the ERP sales order's header when the sync last saved it (ErpDocumentLines.HeaderHash).</summary>
        public string? ErpHash { get; set; }
        public Guid? PriceBookId { get; set; }
        public string? CurrencyCode { get; set; }

        public Order(string orderNumber, Guid accountId, Guid? opportunityId, Guid? contractId, Guid? quoteId,
            string status, DateTime? orderDate, decimal? totalAmount)
        {
            OrderNumber = orderNumber;
            AccountId = accountId;
            OpportunityId = opportunityId;
            ContractId = contractId;
            QuoteId = quoteId;
            Status = status;
            OrderDate = orderDate;
            TotalAmount = totalAmount;
        }

        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
        [ForeignKey("ContractId")]
        public virtual CRM.Models.Contract? Contract { get; set; }
        [ForeignKey("QuoteId")]
        public virtual CRM.Models.Quote? Quote { get; set; }
        public virtual ICollection<CRM.Models.OrderLineItem> OrderLineItems { get; set; } = new List<CRM.Models.OrderLineItem>();
    }
}