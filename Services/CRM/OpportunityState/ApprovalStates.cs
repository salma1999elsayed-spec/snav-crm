using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.OpportunityState
{
    /// <summary>
    /// An opportunity's approval status (OpportunityState), as in a standard approval process:
    /// Open (not submitted, the web client's Draft) → Pending Approval → Approved / Rejected.
    /// Every tenant has its own four rows, found by name. New rows get the tenant's seed ids (CRM.Shared.SeedIds);
    /// the tenant seeded first keeps the fixed ids it was seeded with.
    /// </summary>
    public static class ApprovalStates
    {
        public const string Open = "Open";
        public const string PendingApproval = "Pending Approval";
        public const string Approved = "Approved";
        public const string Rejected = "Rejected";

        private static readonly string[] Names = { Open, PendingApproval, Approved, Rejected };

        /// <summary>
        /// Adds whichever of the four states the current tenant is missing, by name (any case). Rows added in this
        /// unit of work but not saved yet count too. Returns how many were added.
        /// </summary>
        public static async System.Threading.Tasks.Task<int> EnsureAsync(ApplicationDbContext context, CancellationToken cancellationToken = default)
        {
            var tenant = CRM.Shared.SeedIds.TenantOf(context);
            var set = context.Set<CRM.OpportunityState.Models.OpportunityState>();
            var existing = (await set.AsNoTracking().Select(s => new { s.Id, s.Name }).ToListAsync(cancellationToken))
                .Concat(set.Local.Select(s => new { s.Id, s.Name }))
                .ToList();
            var added = 0;
            foreach (var name in Names)
            {
                if (existing.Any(s => string.Equals((s.Name ?? "").Trim(), name, StringComparison.OrdinalIgnoreCase))) continue;
                var id = CRM.Shared.SeedIds.For(tenant, nameof(CRM.OpportunityState.Models.OpportunityState), name);
                // The tenant may hold the id under another (renamed) state: then a new id, never a duplicate key.
                var useId = existing.Any(s => s.Id == id) ? Guid.NewGuid() : id;
                await set.AddAsync(new CRM.OpportunityState.Models.OpportunityState { Id = useId, Name = name }, cancellationToken);
                added++;
            }
            return added;
        }

        /// <summary>The current tenant's Open state (by name), or null when it has none.</summary>
        public static Guid? OpenId(ApplicationDbContext context) =>
            context.Set<CRM.OpportunityState.Models.OpportunityState>().Local
                .Where(s => string.Equals(s.Name, Open, StringComparison.OrdinalIgnoreCase)).Select(s => (Guid?)s.Id).FirstOrDefault()
            ?? context.Set<CRM.OpportunityState.Models.OpportunityState>().AsNoTracking()
                .Where(s => s.Name == Open).Select(s => (Guid?)s.Id).FirstOrDefault();

        /// <summary>
        /// New opportunities that were given no state start Open: the current tenant's own Open state, not a fixed id
        /// that only one tenant has. Called on save.
        /// </summary>
        public static void StampOpenState(ApplicationDbContext context)
        {
            Guid? open = null;
            var resolved = false;
            foreach (var entry in context.ChangeTracker.Entries<CRM.Models.Opportunity>())
            {
                if (entry.State != EntityState.Added || entry.Entity.OpportunityStateId is not null)
                {
                    continue;
                }
                if (!resolved)
                {
                    open = OpenId(context);
                    resolved = true;
                }
                entry.Entity.OpportunityStateId = open;
            }
        }
    }
}
