using System.Linq.Expressions;
using BuildingBlocks.Web;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Shared
{
    /// <summary>
    /// Whose records the signed-in user may see: themselves, their direct reports, and the members of a department they
    /// manage; everyone when they are a CRM admin. Nobody when there is no user. The tenant query filter applies on
    /// top, so this never reaches another tenant's rows.
    /// </summary>
    /// <remarks>
    /// A record belongs to the user in its owner column (today CreatedBy). Records without a real owner (null, empty,
    /// "0" = system/seed, the empty GUID) belong to nobody, so only admins see them.
    /// </remarks>
    public sealed class VisibleOwners
    {
        public static readonly VisibleOwners None = new(null, false, Array.Empty<string>(), Array.Empty<string>());

        public VisibleOwners(string? userId, bool all, IReadOnlyList<string> reports, IReadOnlyList<string> departmentMembers)
        {
            UserId = userId;
            All = all;
            Reports = reports;
            DepartmentMembers = departmentMembers;
            UserIds = (userId is null ? Array.Empty<string>() : new[] { userId })
                .Concat(reports).Concat(departmentMembers)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        }

        /// <summary>The signed-in user; null when there is none.</summary>
        public string? UserId { get; }

        /// <summary>Every record of the tenant (CRM admin).</summary>
        public bool All { get; }

        /// <summary>Users whose manager is this user.</summary>
        public IReadOnlyList<string> Reports { get; }

        /// <summary>Users of the department this user manages (empty when they manage none).</summary>
        public IReadOnlyList<string> DepartmentMembers { get; }

        /// <summary>The user, their reports and their department's members: the owners whose records they see.</summary>
        public IReadOnlyList<string> UserIds { get; }

        /// <summary>
        /// True for an id that can own records: not empty, not the system user "0", not the empty GUID, and not a service
        /// principal such as an API key ("apikey:{id}": ids with a colon are never users).
        /// </summary>
        public static bool IsRealUserId(string? id) =>
            !string.IsNullOrWhiteSpace(id) && id.Trim() != "0" && !id.Contains(':') && !(Guid.TryParse(id, out var g) && g == Guid.Empty);
    }

    /// <summary>Computes the signed-in user's <see cref="VisibleOwners"/> once per request.</summary>
    public interface IRecordVisibility
    {
        System.Threading.Tasks.Task<VisibleOwners> GetAsync(CancellationToken cancellationToken = default);
    }

    public sealed class RecordVisibility : IRecordVisibility
    {
        /// <summary>The role that sees every record of the tenant.</summary>
        public const string AdminRole = "CRM.Admin";

        private readonly ApplicationDbContext _context;
        private readonly ICurrentTenantAndUserProvider _user;
        private VisibleOwners? _cached;

        public RecordVisibility(ApplicationDbContext context, ICurrentTenantAndUserProvider user)
        {
            _context = context;
            _user = user;
        }

        public async System.Threading.Tasks.Task<VisibleOwners> GetAsync(CancellationToken cancellationToken = default)
        {
            if (_cached is not null)
            {
                return _cached;
            }

            var userId = _user.GetCurrentUserId()?.Trim();
            if (!VisibleOwners.IsRealUserId(userId))
            {
                return _cached = VisibleOwners.None;
            }

            var isAdmin = (_user.GetCurrentUserRoles() ?? string.Empty)
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Contains(AdminRole, StringComparer.OrdinalIgnoreCase);

            var users = _context.Set<CRM.UserManagement.Models.UserManagement>().AsNoTracking();
            var reports = await users.Where(u => u.ManagerUserId == userId && u.UserId != null)
                .Select(u => u.UserId!).ToListAsync(cancellationToken);

            var departmentMembers = new List<string>();
            if (Guid.TryParse(userId, out var userGuid))
            {
                var departmentIds = _context.Set<CRM.Department.Models.Department>().AsNoTracking()
                    .Where(d => d.ManagerUserId == userGuid).Select(d => (Guid?)d.Id);
                departmentMembers = await users.Where(u => u.UserId != null && departmentIds.Contains(u.DepartmentId))
                    .Select(u => u.UserId!).ToListAsync(cancellationToken);
            }

            return _cached = new VisibleOwners(userId, isAdmin,
                reports.Where(VisibleOwners.IsRealUserId).ToList(),
                departmentMembers.Where(VisibleOwners.IsRealUserId).ToList());
        }
    }

    public static class RecordVisibilityExtensions
    {
        /// <summary>
        /// Keeps the rows whose owner (<paramref name="owner"/>, e.g. <c>x =&gt; x.CreatedBy</c>) is one of
        /// <paramref name="visible"/>'s users, or that match <paramref name="alsoVisible"/> (records shared with every
        /// user). Everything when the user is an admin; nothing (but <paramref name="alsoVisible"/>) without a user.
        /// </summary>
        public static IQueryable<T> VisibleTo<T>(this IQueryable<T> query, VisibleOwners visible,
            Expression<Func<T, string?>> owner, Expression<Func<T, bool>>? alsoVisible = null)
        {
            if (visible.All)
            {
                return query;
            }

            var row = owner.Parameters[0];
            var ids = new OwnerIds(visible.UserIds.ToList());
            Expression body = Expression.Call(typeof(Enumerable), nameof(Enumerable.Contains), new[] { typeof(string) },
                Expression.Property(Expression.Constant(ids), nameof(OwnerIds.Values)), owner.Body);
            if (alsoVisible is not null)
            {
                body = Expression.OrElse(body, new ReplaceParameter(alsoVisible.Parameters[0], row).Visit(alsoVisible.Body));
            }
            return query.Where(Expression.Lambda<Func<T, bool>>(body, row));
        }

        /// <summary>Holds the ids so EF sends them as one parameter instead of inlining them.</summary>
        private sealed record OwnerIds(List<string> Values);

        private sealed class ReplaceParameter : ExpressionVisitor
        {
            private readonly ParameterExpression _from;
            private readonly ParameterExpression _to;

            public ReplaceParameter(ParameterExpression from, ParameterExpression to)
            {
                _from = from;
                _to = to;
            }

            protected override Expression VisitParameter(ParameterExpression node) => node == _from ? _to : node;
        }
    }
}
