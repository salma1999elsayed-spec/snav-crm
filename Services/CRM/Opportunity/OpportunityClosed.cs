using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Opportunity;

/// <summary>
/// A deal at Closed Won or Closed Lost is closed: its approval status no longer moves (no Approve, Reject or
/// Reopen), since there is nothing left to approve on it.
/// </summary>
public static class OpportunityClosed
{
    /// <summary>Whether a stage closes the deal, by its name (stage names are kept in Description).</summary>
    public static bool IsClosedStage(string? stageName)
    {
        var name = (stageName ?? "").Trim();
        return string.Equals(name, "Closed Won", StringComparison.OrdinalIgnoreCase)
            || string.Equals(name, "Closed Lost", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Refuses (400) an approval change on a deal whose stage is Closed Won or Closed Lost.</summary>
    public static async System.Threading.Tasks.Task EnsureApprovalCanChangeAsync(ApplicationDbContext context, Guid? stageId, CancellationToken cancellationToken)
    {
        if (stageId is not Guid id)
            return;
        var stageName = await context.Set<CRM.Models.OpportunityStage>().AsNoTracking()
            .Where(s => s.Id == id).Select(s => s.Description).FirstOrDefaultAsync(cancellationToken);
        if (IsClosedStage(stageName))
            throw new BuildingBlocks.Exceptions.ValidationException(
                $"This opportunity is {stageName!.Trim()}: a closed deal cannot be approved, rejected or reopened.");
    }
}
