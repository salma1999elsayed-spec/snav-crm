using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Task;

/// <summary>
/// What goes with a deleted task, call or meeting. The foreign keys onto Task and Activity have no
/// cascade, so a row still pointing at one made the database refuse the delete ("An error occurred
/// while saving the entity changes"). Deleting an activity removes only it: its
/// own comments and invitations go with it, and every other record that named it is kept, unlinked.
/// </summary>
public static class ActivityDeletion
{
    /// <summary>Clears what points at a task before it is removed.</summary>
    public static async System.Threading.Tasks.Task UnlinkTaskAsync(ApplicationDbContext context, Guid taskId, CancellationToken cancellationToken)
    {
        var comments = await context.Set<CRM.Models.TaskComment>().Where(x => x.TaskId == taskId).ToListAsync(cancellationToken);
        context.RemoveRange(comments);
        foreach (var mail in await context.Set<CRM.Models.Mail>().Where(x => x.TaskId == taskId).ToListAsync(cancellationToken))
        {
            mail.TaskId = null;
        }
        await UnlinkFollowUpsAsync(context, taskId, cancellationToken);
    }

    /// <summary>Clears what points at a meeting before it is removed.</summary>
    public static async System.Threading.Tasks.Task UnlinkMeetingAsync(ApplicationDbContext context, Guid activityId, CancellationToken cancellationToken)
    {
        context.RemoveRange(await context.Set<CRM.Models.ActivityLeadAttendee>().Where(x => x.ActivityId == activityId).ToListAsync(cancellationToken));
        context.RemoveRange(await context.Set<CRM.Models.ActivityContactAttendee>().Where(x => x.ActivityId == activityId).ToListAsync(cancellationToken));
        context.RemoveRange(await context.Set<CRM.Models.ActivityEmployeeAttendee>().Where(x => x.ActivityId == activityId).ToListAsync(cancellationToken));
        foreach (var task in await context.Set<CRM.Models.Task>().Where(x => x.ActivityId == activityId).ToListAsync(cancellationToken))
        {
            task.ActivityId = null;
        }
        foreach (var attachment in await context.Set<CRM.Models.Attachment>().Where(x => x.ActivityId == activityId).ToListAsync(cancellationToken))
        {
            attachment.ActivityId = null;
        }
        await UnlinkFollowUpsAsync(context, activityId, cancellationToken);
    }

    /// <summary>Follow-ups of the deleted activity stay, as activities of their own (ActivityThreads).</summary>
    private static async System.Threading.Tasks.Task UnlinkFollowUpsAsync(ApplicationDbContext context, Guid parentId, CancellationToken cancellationToken)
    {
        foreach (var t in await context.Set<CRM.Models.Task>().Where(x => x.ParentTaskId == parentId).ToListAsync(cancellationToken)) { t.ParentTaskId = null; }
        foreach (var a in await context.Set<CRM.Models.Activity>().Where(x => x.ParentTaskId == parentId).ToListAsync(cancellationToken)) { a.ParentTaskId = null; }
        foreach (var e in await context.Set<CRM.Models.EmailMessage>().Where(x => x.ParentTaskId == parentId).ToListAsync(cancellationToken)) { e.ParentTaskId = null; }
    }
}
