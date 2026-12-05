using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.Extensions.Caching.Memory;

namespace CRM.ExecutiveSummary
{
    /// <summary>
    /// A short-lived cache of executive summaries (step B4), so repeated views and real-time bursts do not recompute
    /// them. An entry is one caller's view: the key holds the tenant, the tenant's generation, the user, whether they see
    /// everything (CRM admin), and the normalized filters, so no caller ever gets another's figures. Every save that
    /// changes what a summary reads moves the tenant to a new generation (<see cref="ExecutiveSummaryInvalidation"/>),
    /// so the next view is computed afresh; entries of older generations simply expire. In memory, per API instance:
    /// with several instances, a change made on another one shows after at most <see cref="Ttl"/>.
    /// </summary>
    public interface IExecutiveSummaryCache
    {
        /// <summary>The cache key for this caller and these (already normalized) filters, in the tenant's current generation.</summary>
        string Key(string tenantId, string userId, bool allRecords, DateTime? from, DateTime? to, string? ownerId, string? channel, decimal? threshold);

        bool TryGet(string key, out ExecutiveSummaryView? view);

        void Set(string key, ExecutiveSummaryView view);

        /// <summary>The tenant's figures changed: its cached summaries are not used again.</summary>
        void Invalidate(string tenantId);

        long Generation(string tenantId);
    }

    public sealed class ExecutiveSummaryCache : IExecutiveSummaryCache
    {
        /// <summary>How long a summary is reused when nothing in the workspace changes.</summary>
        public static readonly TimeSpan Ttl = TimeSpan.FromSeconds(20);

        private readonly IMemoryCache _cache;
        private readonly ConcurrentDictionary<string, long> _generations = new(StringComparer.OrdinalIgnoreCase);

        public ExecutiveSummaryCache(IMemoryCache cache) => _cache = cache;

        public string Key(string tenantId, string userId, bool allRecords, DateTime? from, DateTime? to, string? ownerId, string? channel, decimal? threshold) =>
            string.Join('|', "exec-summary", tenantId.ToLowerInvariant(), Generation(tenantId), userId.ToLowerInvariant(), allRecords ? "all" : "team",
                from?.ToString("O") ?? "-", to?.ToString("O") ?? "-", ownerId?.ToLowerInvariant() ?? "-", channel ?? "-",
                threshold?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "workspace");

        public bool TryGet(string key, out ExecutiveSummaryView? view) => _cache.TryGetValue(key, out view);

        public void Set(string key, ExecutiveSummaryView view) => _cache.Set(key, view, Ttl);

        public void Invalidate(string tenantId)
        {
            if (!string.IsNullOrWhiteSpace(tenantId)) _generations.AddOrUpdate(tenantId, 1, (_, g) => g + 1);
        }

        public long Generation(string tenantId) => _generations.TryGetValue(tenantId, out var g) ? g : 0;
    }

    /// <summary>
    /// What a save must change for the executive summary to be recomputed: anything it reads (deals, leads, conversations
    /// and their messages, channel accounts, tasks and meetings, stages, the team, the threshold setting). Called from
    /// ApplicationDbContext: looked at before the save, applied after it succeeds.
    /// </summary>
    public static class ExecutiveSummaryInvalidation
    {
        private static readonly HashSet<Type> Watched = new()
        {
            typeof(CRM.Models.Lead), typeof(CRM.Models.Opportunity), typeof(CRM.Models.OpportunityStage),
            typeof(CRM.Conversations.Conversation), typeof(CRM.Conversations.ConversationMessage), typeof(CRM.Conversations.ChannelAccount),
            typeof(CRM.Models.Task), typeof(CRM.Models.Activity),
            typeof(CRM.UserManagement.Models.UserManagement), typeof(global::CRM.Department.Models.Department),
            typeof(CRM.ModuleParameters.Models.ModuleParameter),
        };

        public static bool Affects(ChangeTracker tracker) =>
            tracker.Entries().Any(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted
                                       && Watched.Contains(e.Metadata.ClrType));
    }
}
