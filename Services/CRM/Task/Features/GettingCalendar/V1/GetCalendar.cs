// CRM/Task/Features/GettingCalendar/V1/GetCalendar.cs
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Web;
using CRM.Data;
namespace CRM.Task.Features.GettingCalendar.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// The calendar between two dates. Scope "team" covers the current user and everyone who reports
/// to them, directly or further down (UserManagement.ManagerUserId); anything else covers the
/// current user alone. OwnerId narrows it to one of those users, and naming anyone outside them
/// is forbidden.
/// </summary>
public record GetCalendar(DateTime StartDate, DateTime EndDate, string? OwnerId, string? Scope = null) : IQuery<CalendarResult>;

public static class CalendarScopes
{
    public const string Mine = "mine";
    public const string Team = "team";
}

public record CalendarEventItem(Guid Id, string? Subject, DateTime? StartDateTime, DateTime? EndDateTime, bool AllDay, string ItemType,
    string? OwnerId = null, string? Description = null, string? MeetingUrl = null,
    Guid? AccountId = null, Guid? OpportunityId = null, Guid? ContactId = null);
public record CalendarTaskItem(Guid Id, string? Description, DateTime? DueDate, string Status, string? AssignedTo, string ItemType,
    string? OwnerId = null, string? CallDisposition = null, DateTime? CompletedDateTime = null,
    Guid? LeadId = null, Guid? ContactId = null, Guid? AccountId = null, Guid? OpportunityId = null);

/// <param name="TeamUserIds">The users the calendar may show: the current user first, then their reports.</param>
public record CalendarResult(System.Collections.Generic.List<CalendarEventItem> Events, System.Collections.Generic.List<CalendarTaskItem> Tasks,
    System.Collections.Generic.List<string>? TeamUserIds = null);

public class GetCalendarHandler : IQueryHandler<GetCalendar, CalendarResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetCalendarHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public GetCalendarHandler(ApplicationDbContext context, ILogger<GetCalendarHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<CalendarResult> Handle(GetCalendar request, CancellationToken cancellationToken)
    {
        var me = _userProvider.GetCurrentUserId();
        if (string.IsNullOrWhiteSpace(me))
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("The calendar needs a signed-in user.");

        var team = await TeamOf(me, cancellationToken);
        var users = string.Equals(request.Scope, CalendarScopes.Team, StringComparison.OrdinalIgnoreCase)
            ? team
            : new List<string> { me };
        if (!string.IsNullOrWhiteSpace(request.OwnerId))
        {
            if (!team.Contains(request.OwnerId))
                throw new BuildingBlocks.Exceptions.CustomForbiddenException("You can only see your own calendar and your team's.");
            users = new List<string> { request.OwnerId };
        }

        var activities = await _context.Set<Activity>()
            .Where(x => x.StartDateTime != null && x.StartDateTime >= request.StartDate && x.StartDateTime <= request.EndDate)
            .Where(x => users.Contains(x.CreatedBy))
            .ToListAsync(cancellationToken);

        var meetings = await _context.Set<CRM.Meeting.Models.Meeting>()
            .Where(x => x.From >= request.StartDate && x.From <= request.EndDate)
            .Where(x => users.Contains(x.CreatedBy))
            .ToListAsync(cancellationToken);

        // A task is its assignee's; one assigned to nobody is its creator's.
        var tasks = await _context.Set<CRM.Models.Task>()
            .Where(x => x.DeliveryDate != null && x.DeliveryDate >= request.StartDate && x.DeliveryDate <= request.EndDate)
            .Where(x => (x.AssignedTo != null && x.AssignedTo != "") ? users.Contains(x.AssignedTo) : users.Contains(x.CreatedBy))
            .ToListAsync(cancellationToken);

        var eventItems = activities
            .Select(e => new CalendarEventItem(e.Id, e.Subject, e.StartDateTime, e.EndDateTime, e.AllDay ?? false, "Event",
                e.CreatedBy, e.Agenda ?? e.Description, null, e.AccountId, e.OpportunityId, null))
            .Concat(meetings.Select(m => new CalendarEventItem(m.Id, m.Title, m.From, m.To, false, "Meeting",
                m.CreatedBy, m.Description, m.MeetingUrl, null, null, m.ContactId == Guid.Empty ? null : m.ContactId)))
            .OrderBy(e => e.StartDateTime)
            .ToList();

        var taskItems = tasks
            .Select(t => new CalendarTaskItem(t.Id, t.Description, t.DeliveryDate, t.Status, t.AssignedTo,
                string.IsNullOrEmpty(t.CallDisposition) ? "Task" : "Call",
                string.IsNullOrEmpty(t.AssignedTo) ? t.CreatedBy : t.AssignedTo,
                t.CallDisposition, t.CompletedDateTime, t.LeadId, t.ContactId, t.AccountId, t.OpportunityId))
            .OrderBy(t => t.DueDate)
            .ToList();

        return new CalendarResult(eventItems, taskItems, team);
    }

    /// <summary>The user, then everyone below them in the ManagerUserId chain. A loop in the chain is walked once.</summary>
    private async System.Threading.Tasks.Task<List<string>> TeamOf(string userId, CancellationToken cancellationToken)
    {
        var links = await _context.Set<CRM.UserManagement.Models.UserManagement>()
            .Where(u => u.UserId != null && u.ManagerUserId != null && u.ManagerUserId != "")
            .Select(u => new { u.UserId, u.ManagerUserId })
            .ToListAsync(cancellationToken);
        var reportsOf = links
            .GroupBy(l => l.ManagerUserId!, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.Select(l => l.UserId!).ToList(), StringComparer.OrdinalIgnoreCase);

        var team = new List<string> { userId };
        var seen = new HashSet<string>(team, StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < team.Count; i++)
        {
            if (!reportsOf.TryGetValue(team[i], out var reports)) continue;
            foreach (var report in reports)
                if (seen.Add(report)) team.Add(report);
        }
        return team;
    }
}
