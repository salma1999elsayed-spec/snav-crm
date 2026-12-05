using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Quote : Aggregate<Guid>
    {
        public string Name { get; set; }
        /// <summary>Null for a quotation that came from the ERP: those belong to the account, not to a deal.</summary>
        public Guid? OpportunityId { get; set; }
        public string Status { get; set; } = "Draft";
        public bool IsSynced { get; set; } = false;
        public DateTime? ExpirationDate { get; set; }
        public string? Description { get; set; }

        /// <summary>The ERP warehouse every line is taken from when the quote is sent: its id and its code.</summary>
        public string? WarehouseErpId { get; set; }
        public string? WarehouseCode { get; set; }

        /// <summary>The ERP sales quotation made from this quote, set when it is sent ("Send to ERP").</summary>
        public string? ErpId { get; set; }
        public string? ErpNo { get; set; }
        public DateTime? SentToErpAt { get; set; }

        /// <summary>The state of that sales quotation in the ERP, as the ERP names it, and when the sync last read it.</summary>
        public string? ErpStatus { get; set; }
        public DateTime? ErpStatusAt { get; set; }
        /// <summary>Fingerprint of the ERP quotation's header when the sync last saved it (ErpDocumentLines.HeaderHash).</summary>
        public string? ErpHash { get; set; }

        /// <summary>
        /// Set on a sales quotation pulled from the ERP (the ERP sync): it is read-only in CRM, belongs to
        /// <see cref="AccountId"/>, and its lines are priced from <see cref="PriceBookId"/> in <see cref="CurrencyCode"/>.
        /// </summary>
        public bool FromErp { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? PriceBookId { get; set; }
        public string? CurrencyCode { get; set; }

        public Quote(string name, Guid? opportunityId, string status, bool isSynced, DateTime? expirationDate, string? description)
        {
            Name = name;
            OpportunityId = opportunityId;
            Status = status;
            IsSynced = isSynced;
            ExpirationDate = expirationDate;
            Description = description;
        }

        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        public virtual ICollection<CRM.Models.QuoteLineItem> QuoteLineItems { get; set; } = new List<CRM.Models.QuoteLineItem>();
    }
}