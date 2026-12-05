using BuildingBlocks.Core.Model;

namespace CRM.Audit
{
    /// <summary>
    /// One audited event of a tenant: a saved create, update or delete of a CRM record (<see cref="AuditCapture"/>), or a
    /// sign-in event (<see cref="IAuditWriter"/>). Append-only: the context refuses to change or delete a row, and the
    /// trigger <see cref="EfConfigAuditLog.AppendOnlyTrigger"/> refuses it in SQL. CreatedAt is when it happened (UTC);
    /// LastModified stays empty. The tenant filter and tenant stamping of every aggregate apply.
    /// </summary>
    public record AuditLog : Aggregate<Guid>
    {
        /// <summary>One of <see cref="AuditActions"/>.</summary>
        public string Action { get; set; } = string.Empty;

        /// <summary>One of <see cref="AuditActorTypes"/>.</summary>
        public string ActorType { get; set; } = string.Empty;

        /// <summary>The user id (<c>sub</c>; <c>apikey:{id}</c> for API keys); null for the system.</summary>
        public string? ActorId { get; set; }

        /// <summary>The actor's e-mail and name at the time, so the row still reads right after the user is gone.</summary>
        public string? ActorEmail { get; set; }

        public string? ActorName { get; set; }

        /// <summary>The address of the connection the request came from (no proxy headers are read).</summary>
        public string? IpAddress { get; set; }

        /// <summary>The entity type (e.g. "Account") and its id; null for sign-in events.</summary>
        public string? EntityName { get; set; }

        public string? EntityId { get; set; }

        /// <summary>JSON array of <see cref="AuditChange"/> (<c>{ field, old, new }</c>, values clipped), or null.</summary>
        public string? Changes { get; set; }

        /// <summary>The request's X-Correlation-Id, tying together the rows one request wrote.</summary>
        public string? CorrelationId { get; set; }
    }

    public static class AuditActions
    {
        public const string Create = "Create";
        public const string Update = "Update";
        public const string Delete = "Delete";
        public const string Login = "Login";
        public const string LoginFailed = "LoginFailed";
        public const string Logout = "Logout";
        public const string Export = "Export";
    }

    public static class AuditActorTypes
    {
        /// <summary>A staff user (InternalStaff).</summary>
        public const string User = "User";
        /// <summary>A customer portal user (PortalCustomer).</summary>
        public const string Portal = "Portal";
        /// <summary>An API key (SystemIntegration).</summary>
        public const string ApiKey = "ApiKey";
        /// <summary>No signed-in caller: background jobs, startup, anonymous requests.</summary>
        public const string System = "System";
    }

    /// <summary>One field of an audited change; serialised as <c>{ "field", "old", "new" }</c>.</summary>
    public sealed record AuditChange(string Field, string? Old, string? New);
}
