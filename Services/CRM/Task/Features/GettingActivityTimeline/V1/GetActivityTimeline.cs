// CRM/Task/Features/GettingActivityTimeline/V1/GetActivityTimeline.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Task.Features.GettingActivityTimeline.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetActivityTimeline(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? CaseId = null) : IQuery<ActivityTimelineResult>;

public record TimelineTaskItem(Guid Id, string? Description, string Status, DateTime? DueDate, DateTime? CompletedDateTime, string? CallDisposition, string ItemType,
    Guid? ParentTaskId = null, string? AssignedTo = null, string? CreatedBy = null);
public record TimelineEventItem(Guid Id, string? Subject, DateTime? StartDateTime, DateTime? EndDateTime, string ItemType,
    Guid? ParentTaskId = null, string? CreatedBy = null, string? Agenda = null);
public record TimelineEmailItem(Guid Id, string Subject, string? ToAddress, DateTime? SentDateTime, string ItemType,
    Guid? ParentTaskId = null, string? CreatedBy = null);

public record ActivityTimelineResult(
    System.Collections.Generic.List<TimelineTaskItem> UpcomingTasks,
    System.Collections.Generic.List<TimelineEventItem> UpcomingEvents,
    System.Collections.Generic.List<TimelineTaskItem> HistoryTasksAndCalls,
    System.Collections.Generic.List<TimelineEventItem> HistoryEvents,
    System.Collections.Generic.List<TimelineEmailItem> HistoryEmails
);

public class GetActivityTimelineHandler : IQueryHandler<GetActivityTimeline, ActivityTimelineResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetActivityTimelineHandler> _logger;
    public GetActivityTimelineHandler(ApplicationDbContext context, ILogger<GetActivityTimelineHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<ActivityTimelineResult> Handle(GetActivityTimeline request, CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;

        // A timeline is always for a record; with none given every filter below is skipped and
        // the whole tenant's tasks, meetings and emails would come back.
        var onRecord = request.LeadId.HasValue || request.ContactId.HasValue || request.AccountId.HasValue || request.OpportunityId.HasValue;
        if (!onRecord && !request.CaseId.HasValue)
            return new ActivityTimelineResult(new(), new(), new(), new(), new());

        // An account's timeline rolls up its contacts' and opportunities' activities; an opportunity's
        // takes its primary contact's too (roll-up). Each id list is the record's own.
        var accountContacts = request.AccountId.HasValue
            ? _context.Set<Contact>().Where(c => c.AccountId == request.AccountId.Value).Select(c => (Guid?)c.Id)
            : null;
        var accountOpportunities = request.AccountId.HasValue
            ? _context.Set<Opportunity>().Where(o => o.AccountId == request.AccountId.Value).Select(o => (Guid?)o.Id)
            : null;
        var primaryContacts = request.OpportunityId.HasValue
            ? _context.Set<OpportunityContactRole>().Where(r => r.OpportunityId == request.OpportunityId.Value && r.IsPrimary).Select(r => (Guid?)r.ContactId)
            : null;

        var taskQuery = _context.Set<CRM.Models.Task>().AsQueryable();
        if (request.LeadId.HasValue) taskQuery = taskQuery.Where(x => x.LeadId == request.LeadId.Value);
        if (request.ContactId.HasValue) taskQuery = taskQuery.Where(x => x.ContactId == request.ContactId.Value);
        if (request.AccountId.HasValue) taskQuery = taskQuery.Where(x => x.AccountId == request.AccountId.Value
            || accountContacts!.Contains(x.ContactId) || accountOpportunities!.Contains(x.OpportunityId));
        if (request.OpportunityId.HasValue) taskQuery = taskQuery.Where(x => x.OpportunityId == request.OpportunityId.Value
            || (x.OpportunityId == null && primaryContacts!.Contains(x.ContactId)));
        if (request.CaseId.HasValue) taskQuery = taskQuery.Where(x => x.CaseId == request.CaseId.Value);
        var allTasks = await taskQuery.ToListAsync(cancellationToken);

        // Upcoming & Overdue holds open tasks, and calls still ahead. A call whose time has come is a
        // logged call: past activity, never an overdue task, whatever its status says.
        bool IsPast(CRM.Models.Task t) => t.Status == "Completed"
            || (!string.IsNullOrWhiteSpace(t.CallDisposition) && (t.DeliveryDate ?? t.CreatedAt) <= now);
        var upcomingTasks = allTasks
            .Where(t => !IsPast(t))
            .Select(ToItem)
            .OrderBy(t => t.DueDate)
            .ToList();

        var historyTasksAndCalls = allTasks
            .Where(IsPast)
            .Select(ToItem)
            .OrderByDescending(t => t.CompletedDateTime ?? t.DueDate)
            .ToList();

        // A meeting belongs to a lead or contact through its attendees, not a column of its own.
        var activityQuery = _context.Set<Activity>().AsQueryable();
        if (request.AccountId.HasValue) activityQuery = activityQuery.Where(x => x.AccountId == request.AccountId.Value
            || accountOpportunities!.Contains(x.OpportunityId)
            || _context.Set<ActivityContactAttendee>().Any(a => a.ActivityId == x.Id && accountContacts!.Contains(a.ContactId)));
        if (request.OpportunityId.HasValue) activityQuery = activityQuery.Where(x => x.OpportunityId == request.OpportunityId.Value);
        if (request.LeadId.HasValue)
            activityQuery = activityQuery.Where(x => _context.Set<ActivityLeadAttendee>()
                .Any(a => a.ActivityId == x.Id && a.LeadId == request.LeadId.Value));
        if (request.ContactId.HasValue)
            activityQuery = activityQuery.Where(x => _context.Set<ActivityContactAttendee>()
                .Any(a => a.ActivityId == x.Id && a.ContactId == request.ContactId.Value));
        // Meetings and emails have no case column: for a case alone there are none to show.
        var allEvents = onRecord ? await activityQuery.Include(x => x.ActivityState).ToListAsync(cancellationToken) : new List<Activity>();

        // A meeting is past activity once it is marked completed; one without a state, once it has
        // ended. An open meeting whose time has passed stays in Upcoming & Overdue, overdue.
        bool EventDone(Activity e) => e.ActivityState?.Description is { Length: > 0 } state
            ? state.Contains("Complet", StringComparison.OrdinalIgnoreCase)
            : (e.EndDateTime ?? e.StartDateTime) is DateTime end && end < now;

        var upcomingEvents = allEvents
            .Where(e => !EventDone(e))
            .Select(ToEvent)
            .OrderBy(e => e.StartDateTime)
            .ToList();

        var historyEvents = allEvents
            .Where(EventDone)
            .Select(ToEvent)
            .OrderByDescending(e => e.StartDateTime)
            .ToList();

        var emailQuery = _context.Set<CRM.Models.EmailMessage>().AsQueryable();
        if (request.LeadId.HasValue) emailQuery = emailQuery.Where(x => x.LeadId == request.LeadId.Value);
        if (request.ContactId.HasValue) emailQuery = emailQuery.Where(x => x.ContactId == request.ContactId.Value);
        if (request.AccountId.HasValue) emailQuery = emailQuery.Where(x => x.AccountId == request.AccountId.Value
            || accountContacts!.Contains(x.ContactId) || accountOpportunities!.Contains(x.OpportunityId));
        if (request.OpportunityId.HasValue) emailQuery = emailQuery.Where(x => x.OpportunityId == request.OpportunityId.Value
            || (x.OpportunityId == null && primaryContacts!.Contains(x.ContactId)));
        var historyEmails = (onRecord ? await emailQuery.OrderByDescending(x => x.SentDateTime).ToListAsync(cancellationToken) : new List<CRM.Models.EmailMessage>())
            .Select(e => new TimelineEmailItem(e.Id, e.Subject, e.ToAddress, e.SentDateTime, "Email", e.ParentTaskId, e.CreatedBy))
            .ToList();

        return new ActivityTimelineResult(upcomingTasks, upcomingEvents, historyTasksAndCalls, historyEvents, historyEmails);
    }

    private static TimelineTaskItem ToItem(CRM.Models.Task t) =>
        new(t.Id, t.Description, t.Status, t.DeliveryDate, t.CompletedDateTime, t.CallDisposition,
            t.CallDisposition != null ? "Call" : "Task", t.ParentTaskId, t.AssignedTo, t.CreatedBy);

    private static TimelineEventItem ToEvent(Activity e) =>
        new(e.Id, e.Subject, e.StartDateTime, e.EndDateTime, "Event", e.ParentTaskId, e.CreatedBy, e.Agenda);
}