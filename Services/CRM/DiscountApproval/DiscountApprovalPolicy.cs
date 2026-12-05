// CRM/DiscountApproval/DiscountApprovalPolicy.cs
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.DiscountApproval
{
    /// <summary>
    /// Who may approve or reject a discount request. As in a standard CRM approval process, the
    /// decision goes up the hierarchy: the requester's manager, the head of the requester's
    /// department, or anyone whose role sits above the requester's role. Nobody decides their own
    /// request. A request with no recorded requester (raised before requesters were saved) can be
    /// decided by any user who manages people or heads a department.
    /// </summary>
    public static class DiscountApprovalPolicy
    {
        private const int MaxRoleDepth = 20;

        public static async Task<bool> CanDecideAsync(ApplicationDbContext context, string? userId, string? requestedBy, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(userId))
                return false;
            if (string.Equals(userId, requestedBy, StringComparison.OrdinalIgnoreCase))
                return false;

            var users = context.Set<CRM.UserManagement.Models.UserManagement>();
            var userGuid = Guid.TryParse(userId, out var parsed) ? parsed : (Guid?)null;

            if (string.IsNullOrWhiteSpace(requestedBy))
            {
                var managesPeople = await users.AnyAsync(u => u.ManagerUserId == userId, cancellationToken);
                if (managesPeople)
                    return true;
                return userGuid.HasValue && await context.Set<CRM.Department.Models.Department>()
                    .AnyAsync(d => d.ManagerUserId == userGuid, cancellationToken);
            }

            var requester = await users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == requestedBy, cancellationToken);
            if (requester is null)
                return false;

            if (string.Equals(requester.ManagerUserId, userId, StringComparison.OrdinalIgnoreCase))
                return true;

            if (requester.DepartmentId.HasValue && userGuid.HasValue)
            {
                var headsDepartment = await context.Set<CRM.Department.Models.Department>()
                    .AnyAsync(d => d.Id == requester.DepartmentId && d.ManagerUserId == userGuid, cancellationToken);
                if (headsDepartment)
                    return true;
            }

            if (requester.RoleId.HasValue)
            {
                var deciderRoleId = await users.Where(u => u.UserId == userId).Select(u => u.RoleId).FirstOrDefaultAsync(cancellationToken);
                if (deciderRoleId.HasValue && deciderRoleId != requester.RoleId)
                {
                    var roles = context.Set<CRM.Models.Role>();
                    Guid? current = requester.RoleId;
                    for (var depth = 0; depth < MaxRoleDepth && current.HasValue; depth++)
                    {
                        current = await roles.Where(r => r.Id == current).Select(r => r.ParentRoleId).FirstOrDefaultAsync(cancellationToken);
                        if (current == deciderRoleId)
                            return true;
                    }
                }
            }

            return false;
        }
    }
}
