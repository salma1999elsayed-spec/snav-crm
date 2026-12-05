using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CRM.Auth
{
    /// <summary>A workspace user a record can be owned by or assigned to.</summary>
    public sealed record DirectoryUser(string Id, string UserId, string Name, string? Email, bool IsActive);

    /// <summary>
    /// <c>POST api/{tenant}/CRM/Users/v1/all</c>: the workspace's own users (staff who can sign in), by name, for every
    /// Owner / Assigned To / Manager picker. Portal customers and integrations are not listed, nor a user who has not
    /// confirmed their address yet or is locked out. <c>{ "includeInactive": true }</c> lists the locked-out ones too
    /// (marked isActive: false), so a record still owned by one shows its owner's name.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Users/v1")]
    public class UserDirectoryEndpoint : ServiceControllerBase
    {
        private readonly AuthDbContext _auth;
        private readonly ICurrentTenantAndUserProvider _caller;

        public UserDirectoryEndpoint(ILogger<UserDirectoryEndpoint> logger, AuthDbContext auth, ICurrentTenantAndUserProvider caller)
            : base(logger)
        {
            _auth = auth;
            _caller = caller;
        }

        public sealed record DirectoryQuery(bool? IncludeInactive);

        [HttpPost("all")]
        [HttpPost("lookup/all")]
        public async System.Threading.Tasks.Task<IResult> All(string __tenant__, [FromBody] DirectoryQuery? query, CancellationToken ct)
        {
            var tenantId = _caller.GetCurrentTenantId();
            if (string.IsNullOrWhiteSpace(tenantId)) return Results.Json(new { items = Array.Empty<DirectoryUser>() });
            var now = DateTimeOffset.UtcNow;
            var rows = await _auth.Users.AsNoTracking()
                .Where(u => u.TenantId == tenantId && u.UserType == UserType.InternalStaff && u.EmailConfirmed)
                .Select(u => new { u.Id, u.DisplayName, u.Email, u.UserName, Locked = u.LockoutEnd != null && u.LockoutEnd > now })
                .ToListAsync(ct);
            var items = rows
                .Where(u => query?.IncludeInactive == true || !u.Locked)
                .Select(u => new DirectoryUser(u.Id, u.Id, NameOf(u.DisplayName, u.Email, u.UserName), u.Email, !u.Locked))
                .OrderBy(u => u.Name, StringComparer.CurrentCultureIgnoreCase)
                .ToList();
            return Results.Json(new { items });
        }

        private static string NameOf(string? displayName, string? email, string? userName) =>
            !string.IsNullOrWhiteSpace(displayName) ? displayName.Trim()
            : !string.IsNullOrWhiteSpace(email) ? email.Trim()
            : userName ?? "";
    }
}
