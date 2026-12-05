using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.RecordHistory
{
    /// <summary>
    /// What follows a record changing owner: the change goes in the record's
    /// history, and the record's open tasks and calls move to the new owner with it. Only the ones
    /// the old owner had, or that nobody had: a task a colleague is working stays theirs, and
    /// completed ones keep the person who did them.
    ///
    /// Runs inside the update that changes the owner, before its SaveChanges, so the record, its
    /// history row and its tasks are saved together or not at all.
    /// </summary>
    public static class OwnerChange
    {
        public static async System.Threading.Tasks.Task ApplyAsync(ApplicationDbContext context, string entityName, Guid recordId,
            string? oldOwner, string? newOwner, string? userId, CancellationToken cancellationToken)
        {
            if (!IsChange(oldOwner, newOwner)) return;

            RecordHistoryLog.Track(context, entityName, recordId, HistoryFields.Owner, oldOwner, newOwner, userId);

            var tasks = context.Set<CRM.Models.Task>().Where(t => t.Status != "Completed");
            tasks = entityName switch
            {
                HistoryEntities.Lead => tasks.Where(t => t.LeadId == recordId),
                HistoryEntities.Account => tasks.Where(t => t.AccountId == recordId),
                HistoryEntities.Contact => tasks.Where(t => t.ContactId == recordId),
                HistoryEntities.Opportunity => tasks.Where(t => t.OpportunityId == recordId),
                _ => tasks.Where(_ => false),
            };
            var previous = (oldOwner ?? "").Trim();
            var open = await tasks
                .Where(t => t.AssignedTo == null || t.AssignedTo == "" || t.AssignedTo == previous)
                .ToListAsync(cancellationToken);

            var now = DateTime.UtcNow;
            foreach (var task in open)
            {
                task.AssignedTo = newOwner!.Trim();
                task.LastModified = now;
                task.LastModifiedBy = string.IsNullOrWhiteSpace(userId) ? "0" : userId;
            }
        }

        /// <summary>A new owner was given, and it is not the one the record has.</summary>
        public static bool IsChange(string? oldOwner, string? newOwner)
            => !string.IsNullOrWhiteSpace(newOwner)
               && !string.Equals(oldOwner?.Trim(), newOwner.Trim(), StringComparison.OrdinalIgnoreCase);
    }
}
