using System.Globalization;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Web;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Task.Features.GettingActivityPage.V1;

/// <summary>
/// One row of the activities list: a meeting or event (Kind "activity", from Activitys) or a task or call (Kind
/// "task", from Tasks). DueDate is what the list sorts and filters by: an event's next date or its start, a task's
/// delivery date or the day it was done.
/// </summary>
public class ActivityPageRow
{
    public Guid Id { get; init; }
    public string Kind { get; init; } = "";
    public string? Subject { get; init; }
    public string? ActivityType { get; init; }
    public Guid? ActivityTypeId { get; init; }
    public Guid? AccountId { get; init; }
    public string? AccountName { get; init; }
    public DateTime? DueDate { get; init; }
    public string? Status { get; init; }
    public string? Priority { get; init; }
    public string? AssignedTo { get; init; }
    public string? CreatedBy { get; init; }
    public DateTime CreatedAt { get; init; }
    public string? Description { get; init; }
    public bool Completed { get; init; }
}

/// <summary>
/// The activities list (Tasks/GetActivityPage): the user's own meetings and events and every task and call, in one
/// page, searched by subject or account, filtered and sorted on the server. It replaces reading every Activitys and
/// Tasks page into the browser. Filters: Kind (activity/task), ActivityTypeId, ActivityType (its name, e.g. "Call"),
/// AccountId, AssignedTo (IN), CreatedBy, Completed (true/false), DueFrom and DueTo. Sorts: DueDate, Subject,
/// ActivityType, AccountName, Status, Priority, CreatedAt (the default, newest first).
/// </summary>
public record GetActivityPage(CommonGetPageReqDto Request) : IQuery<GetActivityPageResult>;
public record GetActivityPageResult(System.Collections.Generic.List<ActivityPageRow> Items, CommonPageInfoResDto PageInfo);

public class GetActivityPageHandler : IQueryHandler<GetActivityPage, GetActivityPageResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ISettings _settings;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public GetActivityPageHandler(ApplicationDbContext context, ISettings settings, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _settings = settings;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<GetActivityPageResult> Handle(GetActivityPage request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var userId = _userProvider.GetCurrentUserId();

        // The activities list on its own holds the user's own meetings and events, as Activitys/page does.
        var activities = _context.Set<CRM.Models.Activity>().AsNoTracking()
            .Where(a => a.CreatedBy == userId)
            .Select(a => new ActivityPageRow
            {
                Id = a.Id,
                Kind = "activity",
                Subject = a.Subject ?? a.Description,
                ActivityType = a.ActivityType != null ? a.ActivityType.Description : null,
                ActivityTypeId = a.ActivityTypeId,
                AccountId = a.AccountId,
                AccountName = a.Account != null ? (a.Account.Name ?? a.Account.Description) : null,
                DueDate = a.NextIntermediateDate ?? a.StartDateTime,
                Status = a.ActivityState != null ? a.ActivityState.Description : null,
                Priority = a.ActivityPriority != null ? a.ActivityPriority.Description : null,
                AssignedTo = null,
                CreatedBy = a.CreatedBy,
                CreatedAt = a.CreatedAt,
                Description = null,
                Completed = a.ActivityState != null && a.ActivityState.Description != null && a.ActivityState.Description.Contains("Complet"),
            });
        var tasks = _context.Set<CRM.Models.Task>().AsNoTracking()
            .Select(t => new ActivityPageRow
            {
                Id = t.Id,
                Kind = "task",
                Subject = t.Description ?? (t.CallDisposition != null ? "Call" : "Task"),
                ActivityType = t.CallDisposition != null ? "Call" : "Task",
                ActivityTypeId = null,
                AccountId = t.AccountId,
                AccountName = t.Account != null ? (t.Account.Name ?? t.Account.Description) : null,
                DueDate = t.DeliveryDate ?? t.CompletedDateTime,
                Status = t.Status,
                Priority = t.TaskPriority != null ? t.TaskPriority.Description : null,
                AssignedTo = t.AssignedTo,
                CreatedBy = t.CreatedBy,
                CreatedAt = t.CreatedAt,
                Description = t.CallDisposition,
                Completed = t.Status == "Completed",
            });

        // Two queries, not a UNION: the columns differ in store type (an event's subject, a task's description), which
        // EF refuses in a set operation. Each side is sorted and cut to the rows up to the end of the page asked for,
        // and the page is taken from the two merged, so it is exact and never more than pageIndex × pageSize per side.
        var (pageIndex, pageSize) = ListPaging.Resolve(_settings, req);
        var filteredActivities = Filter(activities, req);
        var filteredTasks = Filter(tasks, req);
        var total = await filteredActivities.CountAsync(cancellationToken) + await filteredTasks.CountAsync(cancellationToken);
        var upTo = pageIndex * pageSize;
        var eventRows = await Sort(filteredActivities, req.Orders).Take(upTo).ToListAsync(cancellationToken);
        var taskRows = await Sort(filteredTasks, req.Orders).Take(upTo).ToListAsync(cancellationToken);
        var rows = Sort(eventRows.Concat(taskRows).AsQueryable(), req.Orders)
            .Skip((pageIndex - 1) * pageSize).Take(pageSize).ToList();
        return new GetActivityPageResult(rows, ListPaging.PageInfo(pageIndex, pageSize, total));
    }

    private static IQueryable<ActivityPageRow> Filter(IQueryable<ActivityPageRow> query, CommonGetPageReqDto req)
    {
        var search = PagedQuery.Search(req);
        if (search != null)
            query = query.Where(r => (r.Subject != null && r.Subject.Contains(search)) || (r.AccountName != null && r.AccountName.Contains(search)));

        string? Value(string key) => req.Filters.FirstOrDefault(f => string.Equals(f.Key, key, StringComparison.OrdinalIgnoreCase)).Value?.Value?.Trim() is { Length: > 0 } v ? v : null;
        Guid? Id(string key) => Guid.TryParse(Value(key), out var g) ? g : null;
        DateTime? Date(string key) => DateTime.TryParse(Value(key), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var d) ? d : null;

        if (Value("Kind") is { } kind) query = query.Where(r => r.Kind == kind);
        if (Id("ActivityTypeId") is { } typeId) query = query.Where(r => r.ActivityTypeId == typeId);
        if (Value("ActivityType") is { } typeName) query = query.Where(r => r.ActivityType == typeName);
        if (Id("AccountId") is { } accountId) query = query.Where(r => r.AccountId == accountId);
        if (Value("CreatedBy") is { } createdBy) query = query.Where(r => r.CreatedBy == createdBy);
        if (Value("AssignedTo") is { } assigned)
        {
            var ids = assigned.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
            query = query.Where(r => r.AssignedTo != null && ids.Contains(r.AssignedTo));
        }
        if (bool.TryParse(Value("Completed"), out var completed)) query = query.Where(r => r.Completed == completed);
        if (Date("DueFrom") is { } from) query = query.Where(r => r.DueDate >= from);
        if (Date("DueTo") is { } to) query = query.Where(r => r.DueDate <= to);
        return query;
    }

    private static IQueryable<ActivityPageRow> Sort(IQueryable<ActivityPageRow> query, IDictionary<string, CommonPropOrderValue> orders)
    {
        if (orders.Count == 0)
            return query.OrderByDescending(r => r.CreatedAt);
        var (field, direction) = orders.First();
        var desc = direction == CommonPropOrderValue.Desc;
        return field.ToLowerInvariant() switch
        {
            "duedate" => desc ? query.OrderByDescending(r => r.DueDate) : query.OrderBy(r => r.DueDate),
            "subject" => desc ? query.OrderByDescending(r => r.Subject) : query.OrderBy(r => r.Subject),
            "activitytype" => desc ? query.OrderByDescending(r => r.ActivityType) : query.OrderBy(r => r.ActivityType),
            "accountname" or "account" => desc ? query.OrderByDescending(r => r.AccountName) : query.OrderBy(r => r.AccountName),
            "status" => desc ? query.OrderByDescending(r => r.Status) : query.OrderBy(r => r.Status),
            "priority" => desc ? query.OrderByDescending(r => r.Priority) : query.OrderBy(r => r.Priority),
            _ => desc ? query.OrderByDescending(r => r.CreatedAt) : query.OrderBy(r => r.CreatedAt),
        };
    }
}
