using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Campaign
{
    /// <summary>
    /// Campaign references held by other records (an opportunity's Primary Campaign Source) and the
    /// statuses a campaign member can have.
    /// </summary>
    public static class CampaignLinks
    {
        /// <summary>The standard member statuses; a tenant may use others, so these are not enforced.</summary>
        public static readonly string[] DefaultMemberStatuses = { "Planned", "Sent", "Received", "Opened", "Clicked", "Responded" };

        public const int StatusMaxLength = 40;

        /// <summary>Campaign statuses that take no new members: one that ended or was called off.</summary>
        public static readonly string[] ClosedStatuses = { "Aborted", "Completed" };

        /// <summary>The member statuses that count as a response, by campaign type (as the CRM pages have them).</summary>
        private static readonly Dictionary<string, string[]> RespondedByType = new(StringComparer.OrdinalIgnoreCase)
        {
            ["Email"] = new[] { "Clicked", "Responded" },
            ["Webinar"] = new[] { "Registered", "Attended", "Responded" },
            ["Event"] = new[] { "Registered", "Attended", "Responded" },
            ["Seminar / Conference"] = new[] { "Registered", "Attended", "Responded" },
            ["Advertisement"] = new[] { "Clicked", "Responded" },
            ["Banner Ads"] = new[] { "Clicked", "Responded" },
            ["Telemarketing"] = new[] { "Reached", "Responded" },
        };

        private static readonly string[] DefaultResponded = { "Clicked", "Responded" };

        /// <summary>Whether a member with this status has responded to a campaign of this type (Has Responded).</summary>
        public static bool HasResponded(string? campaignType, string? status)
        {
            var s = (status ?? "").Trim();
            if (s.Length == 0) return false;
            var responded = RespondedByType.TryGetValue((campaignType ?? "").Trim(), out var set) ? set : DefaultResponded;
            return responded.Contains(s, StringComparer.OrdinalIgnoreCase) || s.Equals("Responded", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Whether a campaign with this status takes new members.</summary>
        public static bool AcceptsMembers(string? campaignStatus)
            => !ClosedStatuses.Contains((campaignStatus ?? "").Trim(), StringComparer.OrdinalIgnoreCase);

        /// <summary>The id when it names an existing campaign, otherwise null: a stale or mistyped id is dropped, not saved.</summary>
        public static async Task<Guid?> ExistingOrNullAsync(ApplicationDbContext context, Guid? campaignId, CancellationToken cancellationToken)
        {
            if (!campaignId.HasValue || campaignId.Value == Guid.Empty) return null;
            var exists = await context.Set<CRM.Models.Campaign>().AnyAsync(c => c.Id == campaignId.Value, cancellationToken);
            return exists ? campaignId : null;
        }

        /// <summary>
        /// The campaign a converted lead's deal is attributed to when nobody chose one: the campaign the
        /// lead joined most recently.
        /// </summary>
        public static Task<Guid?> LatestForLeadAsync(ApplicationDbContext context, Guid leadId, CancellationToken cancellationToken)
            => context.Set<CRM.Models.CampaignMember>()
                .Where(m => m.LeadId == leadId)
                .OrderByDescending(m => m.CreatedAt)
                .Select(m => (Guid?)m.CampaignId)
                .FirstOrDefaultAsync(cancellationToken);
    }
}
