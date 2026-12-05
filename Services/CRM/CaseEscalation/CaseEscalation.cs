using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record CaseEscalation : Aggregate<Guid>
    {
        public Guid CaseId { get; set; }
        public string? EscalatedFrom { get; set; }
        public string? EscalatedTo { get; set; }
        public string? Reason { get; set; }
        public DateTime EscalatedAt { get; set; }

        public CaseEscalation(Guid caseId, string? escalatedFrom, string? escalatedTo, string? reason, DateTime escalatedAt)
        {
            CaseId = caseId;
            EscalatedFrom = escalatedFrom;
            EscalatedTo = escalatedTo;
            Reason = reason;
            EscalatedAt = escalatedAt;
        }

        [ForeignKey("CaseId")]
        public virtual CRM.Models.Case? Case { get; set; }
    }
}