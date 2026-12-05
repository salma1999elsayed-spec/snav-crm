using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Case
{
    /// <summary>
    /// Which queue a case may wait in: one of the workspace's (the tenant filter applies), active, whose Supported
    /// Objects include "case". Anything else is refused with the reason, before the case is saved.
    /// </summary>
    public static class CaseQueue
    {
        public const string CaseObject = "case";

        public static async System.Threading.Tasks.Task CheckAsync(ApplicationDbContext context, Guid queueId, CancellationToken ct)
        {
            var queue = await context.Set<CRM.Models.Queue>().AsNoTracking()
                .Where(q => q.Id == queueId).Select(q => new { q.Name, q.IsActive, q.SupportedObjects }).FirstOrDefaultAsync(ct);
            if (queue is null)
                throw new BuildingBlocks.Exceptions.ServiceDomainException("That queue does not exist. Choose another queue.");
            if (!queue.IsActive)
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"The queue \"{queue.Name}\" is inactive. Choose an active queue.");
            if (!Takes(queue.SupportedObjects))
                throw new BuildingBlocks.Exceptions.ServiceDomainException(
                    $"The queue \"{queue.Name}\" does not take cases. Add Cases to its Supported Objects, or choose another queue.");
        }

        /// <summary>A queue's Supported Objects ("lead,case") include cases.</summary>
        public static bool Takes(string? supportedObjects) =>
            (supportedObjects ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Any(o => string.Equals(o, CaseObject, StringComparison.OrdinalIgnoreCase));
    }
}
