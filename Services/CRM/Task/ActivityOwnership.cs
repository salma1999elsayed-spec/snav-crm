using BuildingBlocks.Web;

namespace CRM.Task;

/// <summary>
/// Who may change or delete a task, call or meeting: the user it is assigned to,
/// the user who logged it, or an administrator (the Admin or SystemAdmin role in the token).
/// Everyone else may read it but not change it. The record pages offer the same (activity-access.service).
/// </summary>
public static class ActivityOwnership
{
    private static readonly string[] AdminRoles = { "admin", "systemadmin" };

    /// <summary>
    /// Throws 403 unless the signed-in user may change the activity. An activity with no known owner
    /// (CreatedBy "0", written when no user was signed in, and no assignee) is left open, as before.
    /// </summary>
    public static void EnsureCanChange(ICurrentTenantAndUserProvider user, string? assignedTo, string? createdBy, string action)
    {
        if (IsAdmin(user.GetCurrentUserRoles())) { return; }
        var owners = new[] { assignedTo, createdBy }.Where(IsUserId).Select(id => id!.Trim()).ToList();
        if (owners.Count == 0) { return; }
        var me = user.GetCurrentUserId()?.Trim();
        if (!string.IsNullOrEmpty(me) && owners.Any(id => string.Equals(id, me, StringComparison.OrdinalIgnoreCase))) { return; }
        throw new BuildingBlocks.Exceptions.CustomForbiddenException(
            $"Only the user it is assigned to, the user who logged it, or an administrator can {action}.");
    }

    /// <summary>
    /// Whether the token's roles hold Admin or SystemAdmin, however they are listed: one name, a
    /// comma or semicolon separated list, or a JSON array. "System Admin" counts as SystemAdmin.
    /// </summary>
    public static bool IsAdmin(string? roles)
    {
        if (string.IsNullOrWhiteSpace(roles)) { return false; }
        var trimmed = roles.Trim();
        if (AdminRoles.Contains(Normalize(trimmed))) { return true; }
        return trimmed
            .Split(new[] { ',', ';', '[', ']', '"', '\'', '\n', '\r', '\t' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Any(role => AdminRoles.Contains(Normalize(role)));
    }

    private static string Normalize(string role) => role.Replace(" ", "").Replace("_", "").Replace("-", "").ToLowerInvariant();

    private static bool IsUserId(string? id) => Guid.TryParse(id?.Trim(), out var parsed) && parsed != Guid.Empty;
}
