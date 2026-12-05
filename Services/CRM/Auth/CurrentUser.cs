using System.Security.Claims;
using BuildingBlocks.Tenancy;
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Identity;

namespace CRM.Auth
{
    public sealed record CurrentUserTenant(string Id, string Name, string Slug, string Status);

    /// <summary>200 of <c>GET /api/auth/me</c>. <see cref="ContactId"/> only for a PortalCustomer (their CRM contact).</summary>
    public sealed record CurrentUserResponse(string UserId, string? Email, string? DisplayName, string UserType,
        IReadOnlyList<string> Roles, CurrentUserTenant Tenant, Guid? ContactId);

    public static class CurrentUserEndpoint
    {
        public const string Path = "/api/auth/me";

        /// <summary>
        /// <c>GET /api/auth/me</c>: who the caller is, read from the user and tenant tables rather than the token, so a
        /// renamed user, a role change or a renamed workspace shows at once. Any signed-in user (staff or portal; not
        /// an API key). Mapped on its own, outside the anonymous, rate-limited /api/auth group.
        /// <list type="bullet">
        /// <item>No or invalid token → 401.</item>
        /// <item>A token whose user is gone, locked out, or no longer of that tenant or user type → 401
        /// <c>UserUnavailable</c> (the client signs in again).</item>
        /// <item>The user's workspace is missing or not active → 403 <c>TenantInactive</c>.</item>
        /// </list>
        /// The tenant is the user's own (token "tid", checked against the user row); the URL plays no part.
        /// </summary>
        public static void MapCrmCurrentUserEndpoint(this WebApplication app)
        {
            app.MapGet(Path, async (ClaimsPrincipal principal, UserManager<AppUser> users, ITenantRegistry tenants,
                    HttpContext http, CancellationToken ct) =>
                {
                    http.Response.Headers.CacheControl = "no-store";
                    http.Response.Headers.Pragma = "no-cache";

                    var userId = principal.FindFirstValue(AppClaims.Subject);
                    var user = string.IsNullOrEmpty(userId) ? null : await users.FindByIdAsync(userId);
                    if (user is null
                        || user.TenantId != principal.FindFirstValue(AppClaims.TenantId)
                        || user.UserType.ToString() != principal.FindFirstValue(AppClaims.UserType)
                        || await users.IsLockedOutAsync(user))
                    {
                        return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "UserUnavailable",
                            detail: "The signed-in user is no longer available. Sign in again.");
                    }

                    var tenant = await tenants.FindAsync(user.TenantId, ct);
                    if (tenant is not { IsActive: true })
                    {
                        return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "TenantInactive",
                            detail: "The account's workspace is not active.");
                    }

                    var roles = (await users.GetRolesAsync(user)).OrderBy(r => r, StringComparer.Ordinal).ToList();
                    return Results.Json(new CurrentUserResponse(user.Id, user.Email, user.DisplayName, user.UserType.ToString(),
                        roles, new CurrentUserTenant(tenant.Id, tenant.Name, tenant.Slug, tenant.Status.ToString()),
                        user.UserType == UserType.PortalCustomer ? user.ContactId : null));
                })
                .RequireAuthorization(AuthPolicies.SignedIn)
                .WithTags("Auth")
                .WithName("CurrentUser")
                .WithDescription("The signed-in user and their workspace (name, slug, status), read from the database.");
        }
    }
}
