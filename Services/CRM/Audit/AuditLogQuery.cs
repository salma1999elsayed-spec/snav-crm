namespace CRM.Audit
{
    /// <summary>
    /// The filters of GET AuditLog/v1 and /export (query string). All optional; empty values are ignored. Dates are
    /// ISO 8601 (an offset or Z; none counts as UTC): <c>from</c> inclusive, <c>to</c> exclusive.
    /// </summary>
    public sealed record AuditLogFilter(
        DateTimeOffset? From, DateTimeOffset? To, string? ActorId, string? Action, string? EntityName, string? EntityId)
    {
        public static readonly string[] Actions =
        {
            AuditActions.Create, AuditActions.Update, AuditActions.Delete, AuditActions.Login,
            AuditActions.LoginFailed, AuditActions.Logout, AuditActions.Export,
        };

        private const int MaxIdLength = 250;

        /// <summary>The filter with trimmed values and the action's canonical spelling, or the reasons it is invalid.</summary>
        public (AuditLogFilter? Filter, Dictionary<string, string[]>? Errors) Normalize()
        {
            var errors = new Dictionary<string, string[]>();
            string? action = null;
            if (!string.IsNullOrWhiteSpace(Action))
            {
                action = Actions.FirstOrDefault(a => string.Equals(a, Action.Trim(), StringComparison.OrdinalIgnoreCase));
                if (action is null)
                {
                    errors["action"] = new[] { $"Unknown action. Use one of: {string.Join(", ", Actions)}." };
                }
            }
            if (From is { } from && To is { } to && from >= to)
            {
                errors["to"] = new[] { "'to' must be later than 'from'." };
            }
            foreach (var (name, value) in new[] { ("actorId", ActorId), ("entityName", EntityName), ("entityId", EntityId) })
            {
                if (value?.Trim().Length > MaxIdLength)
                {
                    errors[name] = new[] { $"At most {MaxIdLength} characters." };
                }
            }
            if (errors.Count > 0)
            {
                return (null, errors);
            }
            return (new AuditLogFilter(From, To, Clean(ActorId), action, Clean(EntityName), Clean(EntityId)), null);
        }

        /// <summary>The rows that match (the tenant filter of the context applies on top).</summary>
        public IQueryable<AuditLog> Apply(IQueryable<AuditLog> rows)
        {
            if (From is { } from)
            {
                var start = from.UtcDateTime;
                rows = rows.Where(a => a.CreatedAt >= start);
            }
            if (To is { } to)
            {
                var end = to.UtcDateTime;
                rows = rows.Where(a => a.CreatedAt < end);
            }
            if (ActorId is not null) rows = rows.Where(a => a.ActorId == ActorId);
            if (Action is not null) rows = rows.Where(a => a.Action == Action);
            if (EntityName is not null) rows = rows.Where(a => a.EntityName == EntityName);
            if (EntityId is not null) rows = rows.Where(a => a.EntityId == EntityId);
            return rows;
        }

        /// <summary>The filters that were set, for the Export row: <c>{ field: "filter.from", new: … }</c>.</summary>
        public IEnumerable<AuditChange> AsChanges()
        {
            if (From is { } from) yield return new("filter.from", null, from.UtcDateTime.ToString("O"));
            if (To is { } to) yield return new("filter.to", null, to.UtcDateTime.ToString("O"));
            if (ActorId is not null) yield return new("filter.actorId", null, ActorId);
            if (Action is not null) yield return new("filter.action", null, Action);
            if (EntityName is not null) yield return new("filter.entityName", null, EntityName);
            if (EntityId is not null) yield return new("filter.entityId", null, EntityId);
        }

        private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    /// <summary>One audit row as GET AuditLog/v1 returns it.</summary>
    public sealed record AuditLogItem(Guid Id, DateTime CreatedAt, string Action, string ActorType, string? ActorId,
        string? ActorEmail, string? ActorName, string? IpAddress, string? EntityName, string? EntityId,
        IReadOnlyList<AuditChange> Changes, string? CorrelationId)
    {
        public static AuditLogItem From(AuditLog row) => new(row.Id, DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc),
            row.Action, row.ActorType, row.ActorId, row.ActorEmail, row.ActorName, row.IpAddress, row.EntityName,
            row.EntityId, AuditCapture.ParseChanges(row.Changes), row.CorrelationId);
    }

    public sealed record AuditLogPage(IReadOnlyList<AuditLogItem> Items, int PageIndex, int PageSize, int TotalItems, int TotalPages);

    /// <summary>The "Audit" settings section.</summary>
    public sealed class AuditOptions
    {
        public const string SectionName = "Audit";

        /// <summary>The most audit rows one CSV export may hold; a filter matching more is refused (400).</summary>
        public int ExportMaxRows { get; set; } = 50_000;
    }
}
