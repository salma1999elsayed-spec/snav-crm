// CRM/DiscountApproval/DiscountApprovalResult.cs
namespace CRM.DiscountApproval
{
    public record DiscountApprovalResult(Guid Id, Guid OpportunityId, string? RequestedBy, decimal DiscountPercent, string Status,
        string? ApproverId, string? Comments, DateTime? DecisionDate)
    {
        // Whether the current user may decide this request (see DiscountApprovalPolicy).
        public bool CanDecide { get; init; }

        /// <summary>A request as the API answers it (Mapster cannot build this record: it has no default constructor).</summary>
        public static DiscountApprovalResult From(CRM.Models.DiscountApproval a) =>
            new(a.Id, a.OpportunityId, a.RequestedBy, a.DiscountPercent, a.Status, a.ApproverId, a.Comments, a.DecisionDate);
    }
}
