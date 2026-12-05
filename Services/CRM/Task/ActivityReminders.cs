using CRM.Data;
using Microsoft.EntityFrameworkCore;
using NotificationEvent = CRM.Messaging.RequestForNotificationCreatedDomainEvent;

namespace CRM.Task;

/// <summary>
/// Set Reminder on a task or meeting: when the assignee (a task) or organiser (a meeting) is
/// notified, and how long before it is due that was, for showing the choice again.
/// </summary>
public static class ActivityReminders
{
    /// <summary>The longest offset offered: a week.</summary>
    public const int MaxMinutesBefore = 7 * 24 * 60;

    /// <summary>
    /// The reminder after a save: none sent keeps the stored one; minutes -1 removes it; otherwise
    /// the time and offset sent. Changed says whether it has to go out again.
    /// </summary>
    public static (DateTime? At, int? MinutesBefore, bool Changed) Apply(DateTime? storedAt, int? storedMinutes, DateTime? at, int? minutesBefore)
    {
        if (minutesBefore == -1) { return (null, null, storedAt is not null); }
        if (at is null && minutesBefore is null) { return (storedAt, storedMinutes, false); }
        var minutes = minutesBefore is { } m ? Math.Clamp(m, 0, MaxMinutesBefore) : storedMinutes;
        var when = at is { } a ? DateTime.SpecifyKind(a, DateTimeKind.Utc) : storedAt;
        return (when, minutes, when != storedAt || minutes != storedMinutes);
    }

    /// <summary>
    /// Sends the reminders that are due: a Notification row and a real-time notification to the
    /// user's private channel, for each open task and meeting whose reminder time has come.
    /// Marked sent in the same save, so each goes out once.
    /// </summary>
    public static async Task<int> SendDueAsync(ApplicationDbContext context, DateTime now, CancellationToken cancellationToken)
    {
        var sent = 0;
        var tasks = await context.Set<CRM.Models.Task>()
            .Where(t => t.ReminderAt != null && t.ReminderAt <= now && t.ReminderSentAt == null && t.Status != "Completed")
            .Take(500)
            .ToListAsync(cancellationToken);
        foreach (var task in tasks)
        {
            task.ReminderSentAt = now;
            var user = string.IsNullOrWhiteSpace(task.AssignedTo) ? task.CreatedBy : task.AssignedTo;
            if (string.IsNullOrWhiteSpace(user) || user == "0") { continue; }
            var due = task.DeliveryDate is { } d ? $" It is due {d:MMM d, yyyy}." : "";
            await Notify(context, task, user, $"Reminder: {task.Description}", $"Task \"{task.Description}\" needs your attention.{due}", "Task", task.Id, cancellationToken);
            sent++;
        }

        var meetings = await context.Set<CRM.Models.Activity>()
            .Where(a => a.ReminderAt != null && a.ReminderAt <= now && a.ReminderSentAt == null && (a.EndDateTime == null || a.EndDateTime >= now))
            .Take(500)
            .ToListAsync(cancellationToken);
        foreach (var meeting in meetings)
        {
            meeting.ReminderSentAt = now;
            if (string.IsNullOrWhiteSpace(meeting.CreatedBy) || meeting.CreatedBy == "0") { continue; }
            var subject = meeting.Subject ?? meeting.Description ?? "Meeting";
            var where = string.IsNullOrWhiteSpace(meeting.Location) ? "" : $" Location: {meeting.Location}.";
            var starts = meeting.StartDateTime is { } s ? $" It starts at {s:HH:mm} UTC." : "";
            await Notify(context, meeting, meeting.CreatedBy, $"Reminder: {subject}", $"Meeting \"{subject}\" is coming up.{starts}{where}", "Activity", meeting.Id, cancellationToken);
            sent++;
        }

        if (tasks.Count > 0 || meetings.Count > 0) { await context.SaveChangesAsync(cancellationToken); }
        return sent;
    }

    /// <summary>A Notification row (the CRM's own list) and the platform's real-time notification.</summary>
    public static async System.Threading.Tasks.Task Notify(ApplicationDbContext context, BuildingBlocks.Core.Model.Aggregate<Guid> source,
        string userId, string title, string details, string entityName, Guid entityId, CancellationToken cancellationToken)
    {
        await context.AddAsync(new CRM.Models.Notification(userId, title, details, entityName, entityId), cancellationToken);
        source.AddDomainEvent(new NotificationEvent($"private:{userId}", title, details,
            new Dictionary<string, string> { { "entity", entityName }, { "id", entityId.ToString() } })
        {
            // The ERP BuildingBlocks have no ModuleNames.CRM; this is its value.
            NotificationArea = "CRM",
        });
    }
}
