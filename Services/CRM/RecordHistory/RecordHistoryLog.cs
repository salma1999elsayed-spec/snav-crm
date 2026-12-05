using CRM.Data;

namespace CRM.RecordHistory
{
    public static class HistoryEntities
    {
        public const string Opportunity = "Opportunity";
        public const string Account = "Account";
        public const string Lead = "Lead";
        public const string Contact = "Contact";

        public static readonly string[] All = { Opportunity, Account, Lead, Contact };
    }

    public static class HistoryFields
    {
        public const string Stage = "Stage";
        public const string Type = "Type";
        public const string LifecycleStatus = "Lifecycle Status";
        public const string Active = "Active";
        /// <summary>The owner's user id (Lead/Opportunity AssignTo, Account OwnerName, Contact Owner).</summary>
        public const string Owner = "Owner";
        /// <summary>A contact's Active / Inactive / Left Company, and why (ContactStatusChange).</summary>
        public const string Status = "Status";
        public const string StatusReason = "Status Reason";
        public const string StatusDetails = "Status Details";
        /// <summary>An opportunity's approval status (OpportunityState): Open, Pending Approval, Approved, Rejected.</summary>
        public const string ApprovalStatus = "Approval Status";
    }

    public record RecordHistoryResult(Guid Id, string EntityName, Guid RecordId, string Field, string? OldValue, string? NewValue,
        string? ChangedBy, DateTime ChangedAt);

    /// <summary>
    /// Adds a history row to the context when a tracked value changed. The caller's SaveChanges
    /// writes it together with the change itself, so the history never records an unsaved change.
    /// </summary>
    public static class RecordHistoryLog
    {
        public const int ValueMaxLength = 250;

        public static void Track(ApplicationDbContext context, string entityName, Guid recordId, string field,
            string? oldValue, string? newValue, string? userId)
        {
            oldValue = Clip(oldValue);
            newValue = Clip(newValue);
            if (string.Equals(oldValue, newValue, StringComparison.Ordinal)) return;

            context.Set<CRM.Models.RecordHistory>().Add(new CRM.Models.RecordHistory(entityName, recordId, field, oldValue, newValue)
            {
                Id = Guid.NewGuid(),
                CreatedAt = DateTime.UtcNow,
                CreatedBy = string.IsNullOrWhiteSpace(userId) ? "0" : userId,
            });
        }

        private static string? Clip(string? value)
        {
            var text = value?.Trim();
            if (string.IsNullOrEmpty(text)) return null;
            return text.Length > ValueMaxLength ? text[..ValueMaxLength] : text;
        }
    }
}
