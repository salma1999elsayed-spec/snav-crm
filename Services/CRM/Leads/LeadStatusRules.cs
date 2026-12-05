using CRM.Data;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

namespace CRM.Leads;

/// <summary>
/// The lead status lifecycle: New → Contacted → Nurturing, then closed as either Unqualified or
/// Converted. Converted is terminal and is reached by converting the lead, never by choosing it.
/// </summary>
public static class LeadStatusRules
{
    /// <summary>The state names that mean "converted". A tenant without a Converted state stores it as Qualified.</summary>
    public static readonly string[] ConvertedStates = { "Converted", "Qualified" };

    public static bool IsConvertedState(string? description) =>
        description is not null && ConvertedStates.Any(s => string.Equals(s, description.Trim(), StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// The first contact with a lead moves it from New to Contacted. Called when a task, call or
    /// meeting is added for the lead; a lead past New, or converted, is left where it is. The
    /// change is tracked only: the caller's SaveChanges writes it.
    /// </summary>
    public static async System.Threading.Tasks.Task MarkContactedIfNewAsync(ApplicationDbContext context, Guid? leadId, CancellationToken cancellationToken)
    {
        if (!leadId.HasValue || leadId.Value == Guid.Empty) { return; }
        var lead = await context.Set<Lead>().FirstOrDefaultAsync(x => x.Id == leadId.Value, cancellationToken);
        if (lead is null || lead.IsConverted) { return; }

        var states = await context.Set<CRM.Models.LeadState>()
            .Select(s => new { s.Id, s.Description })
            .ToListAsync(cancellationToken);
        var current = states.FirstOrDefault(s => s.Id == lead.LeadStateId)?.Description?.Trim();
        // A lead with no state at all has not been worked either.
        if (current is not null && !string.Equals(current, "New", StringComparison.OrdinalIgnoreCase)) { return; }

        var contacted = states.FirstOrDefault(s => string.Equals(s.Description?.Trim(), "Contacted", StringComparison.OrdinalIgnoreCase));
        if (contacted is null) { return; }
        lead.LeadStateId = contacted.Id;
        context.Entry(lead).State = EntityState.Modified;
    }
}
