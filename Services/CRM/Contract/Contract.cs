using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Contract : Aggregate<Guid>
    {
        public string ContractNumber { get; set; }
        public Guid AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        public DateTime? StartDate { get; set; }
        public DateTime? EndDate { get; set; }
        public string Status { get; set; } = "Draft";
        public string? RenewalTerms { get; set; }
        public decimal? ContractValue { get; set; }
        public string? Description { get; set; }
        /// <summary>When it was activated; orders can be placed under it from then.</summary>
        public DateTime? ActivatedDate { get; set; }

        public Contract(string contractNumber, Guid accountId, Guid? opportunityId, DateTime? startDate, DateTime? endDate,
            string status, string? renewalTerms, decimal? contractValue)
        {
            ContractNumber = contractNumber;
            AccountId = accountId;
            OpportunityId = opportunityId;
            StartDate = startDate;
            EndDate = endDate;
            Status = status;
            RenewalTerms = renewalTerms;
            ContractValue = contractValue;
        }

        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("OpportunityId")]
        public virtual Opportunity? Opportunity { get; set; }
    }
}