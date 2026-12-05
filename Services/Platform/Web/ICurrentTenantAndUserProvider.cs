namespace BuildingBlocks.Web;

/// <summary>Who is calling, and for which tenant. All members return null/fallbacks outside a request.</summary>
public interface ICurrentTenantAndUserProvider
{
    string? GetCurrentUserId();

    string? GetCurrentTenantId();

    /// <summary>The caller's email, or <c>"system"</c> when there is none.</summary>
    string GetCurrentUserEmailOrGhost();

    /// <summary>The caller's roles, comma-separated, or null when there are none.</summary>
    string? GetCurrentUserRoles();
}
