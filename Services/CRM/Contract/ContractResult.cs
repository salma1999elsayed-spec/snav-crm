// CRM/Contract/ContractResult.cs
namespace CRM.Contract
{
    public record ContractResult(Guid Id, string ContractNumber, Guid AccountId, Guid? OpportunityId, DateTime? StartDate, DateTime? EndDate,
        string Status, string? RenewalTerms, decimal? ContractValue,
        string? AccountName = null, string? Description = null, DateTime? ActivatedDate = null,
        DateTime? CreatedAt = null, string? CreatedBy = null);

    /// <summary>
    /// The contract statuses and how a contract moves between them, as the Contracts page shows
    /// them: Draft -> (In Approval Process) -> Activated -> Terminated. "Expired" is not stored: it
    /// is an Activated contract past its end date.
    /// </summary>
    public static class ContractStatuses
    {
        public const string Draft = "Draft";
        public const string InApproval = "In Approval Process";
        public const string Activated = "Activated";
        public const string Terminated = "Terminated";
        public const string Expired = "Expired";
        public static readonly string[] All = { Draft, InApproval, Activated, Terminated };

        public static string[] Next(string from) => from switch
        {
            Draft => new[] { InApproval, Activated },
            InApproval => new[] { Draft, Activated },
            Activated => new[] { Terminated },
            _ => Array.Empty<string>(),
        };

        /// <summary>The terms (dates, value, renewal terms, description) change only before activation.</summary>
        public static bool TermsEditable(string status) => status == Draft || status == InApproval;
    }
}