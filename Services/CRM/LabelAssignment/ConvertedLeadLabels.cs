using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.LabelAssignment;

/// <summary>
/// A converted lead is a read-only record (locked): its labels cannot be given or taken
/// away any more. Labels of the customer it became are managed on its account or contact.
/// </summary>
public static class ConvertedLeadLabels
{
    public static async System.Threading.Tasks.Task EnsureNotConvertedAsync(ApplicationDbContext context, Guid? leadId, CancellationToken cancellationToken)
    {
        if (!leadId.HasValue) { return; }
        var id = leadId.Value;
        var converted = await context.Set<CRM.Models.Lead>().AnyAsync(x => x.Id == id && x.IsConverted, cancellationToken);
        if (converted)
        {
            throw new BuildingBlocks.Exceptions.ConflictException(
                "This lead has been converted and is read-only: manage its labels on the account or contact it became.");
        }
    }
}
