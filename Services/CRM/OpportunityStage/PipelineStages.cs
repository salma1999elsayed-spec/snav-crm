using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.OpportunityStage
{
    /// <summary>
    /// The pipeline the web client works in (Qualify, Meet &amp; Present, Propose, Negotiate, Closed Won,
    /// Closed Lost), against each tenant's own stage names. Tenants name stages their own way: the
    /// seeded ones are the standard ones (Prospecting, Value Proposition, Perception Analysis,
    /// Proposal/Price Quote, Negotiation/Review), which the client matched to nothing for Meet &amp;
    /// Present, so moving a deal there was kept on the device only.
    /// </summary>
    public static class PipelineStages
    {
        public const string MeetAndPresent = "Meet & Present";

        /// <summary>A tenant's stage name in the pipeline's vocabulary (as the web client's toPipelineStage); the name itself when unknown.</summary>
        public static string Of(string? stageName)
        {
            var name = (stageName ?? "").Trim();
            var key = name.ToLowerInvariant();
            if (key.Length == 0) return "";
            if (key.StartsWith("qualif") || key.StartsWith("prospect") || key.StartsWith("discover")) return "Qualify";
            if (key.StartsWith("meet") || key.StartsWith("value prop") || key.StartsWith("perception")
                || key.StartsWith("needs analysis") || key.StartsWith("id. decision")) return MeetAndPresent;
            if (key.StartsWith("propos")) return "Propose";
            if (key.StartsWith("negotiat")) return "Negotiate";
            if (key.Contains("won")) return "Closed Won";
            if (key.Contains("lost")) return "Closed Lost";
            return name;
        }

        /// <summary>
        /// Gives a tenant whose stages have nothing for Meet &amp; Present (not even Value Proposition or
        /// Perception Analysis) that stage, so the client's pipeline can be saved. Stages added in this
        /// unit of work but not saved yet count too. Returns whether one was added.
        /// </summary>
        public static async System.Threading.Tasks.Task<bool> EnsureMeetAndPresentAsync(ApplicationDbContext context, CancellationToken cancellationToken = default)
        {
            var set = context.Set<CRM.Models.OpportunityStage>();
            var names = (await set.AsNoTracking().Select(s => new { s.Code, s.Description }).ToListAsync(cancellationToken))
                .Concat(set.Local.Select(s => new { s.Code, s.Description }))
                .ToList();
            // A tenant with no stages at all is seeded with the full list elsewhere.
            if (names.Count == 0 || names.Any(n => Of(n.Description) == MeetAndPresent)) return false;

            var next = names
                .Select(n => n.Code ?? "")
                .Where(c => c.StartsWith("ACT-") && int.TryParse(c.Substring(4), out _))
                .Select(c => int.Parse(c.Substring(4)))
                .DefaultIfEmpty(0).Max() + 1;
            await set.AddAsync(new CRM.Models.OpportunityStage($"ACT-{next:D6}", MeetAndPresent, "اجتماع وعرض"), cancellationToken);
            return true;
        }
    }
}
