using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Task;

/// <summary>
/// Threads of a customer interaction: a task, call, meeting or email can follow up on another one
/// (ParentTaskId), and a record's activity history shows each follow-up under the one it came from.
/// </summary>
public static class ActivityThreads
{
    /// <summary>
    /// The parent to store: the id when it names a task, meeting or email that exists, and not the
    /// record itself; null otherwise, so a stale or mistyped id leaves the activity on its own
    /// instead of failing the save.
    /// </summary>
    public static async System.Threading.Tasks.Task<Guid?> ParentOrNullAsync(ApplicationDbContext context, Guid? parentId, Guid selfId, CancellationToken cancellationToken)
    {
        if (!parentId.HasValue || parentId.Value == Guid.Empty || parentId.Value == selfId) { return null; }
        var id = parentId.Value;
        var exists = await context.Set<CRM.Models.Task>().AnyAsync(x => x.Id == id, cancellationToken)
            || await context.Set<CRM.Models.Activity>().AnyAsync(x => x.Id == id, cancellationToken)
            || await context.Set<CRM.Models.EmailMessage>().AnyAsync(x => x.Id == id, cancellationToken);
        return exists ? id : null;
    }

    /// <summary>"Call" for a task with a call result (logged or scheduled), "Task" otherwise.</summary>
    public static string SubtypeOf(string? callDisposition) => string.IsNullOrWhiteSpace(callDisposition) ? "Task" : "Call";

    /// <summary>
    /// What the activity a record follows up on is (Call, Task, Event or Email) and its subject, or
    /// nulls when it names none, or one that is gone.
    /// </summary>
    public static async System.Threading.Tasks.Task<(string? Type, string? Subject)> ParentSummaryAsync(ApplicationDbContext context, Guid? parentId, CancellationToken cancellationToken)
    {
        if (!parentId.HasValue || parentId.Value == Guid.Empty) { return (null, null); }
        var id = parentId.Value;
        var task = await context.Set<CRM.Models.Task>().AsNoTracking().Where(x => x.Id == id)
            .Select(x => new { x.Description, x.CallDisposition }).FirstOrDefaultAsync(cancellationToken);
        if (task is not null) { return (SubtypeOf(task.CallDisposition), task.Description); }
        var meeting = await context.Set<CRM.Models.Activity>().AsNoTracking().Where(x => x.Id == id)
            .Select(x => new { x.Subject, x.Description }).FirstOrDefaultAsync(cancellationToken);
        if (meeting is not null) { return ("Event", string.IsNullOrWhiteSpace(meeting.Subject) ? meeting.Description : meeting.Subject); }
        var email = await context.Set<CRM.Models.EmailMessage>().AsNoTracking().Where(x => x.Id == id)
            .Select(x => x.Subject).FirstOrDefaultAsync(cancellationToken);
        return email is not null ? ("Email", email) : (null, null);
    }
}
