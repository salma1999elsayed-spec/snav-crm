using System.Security.Claims;
using BuildingBlocks.Core;
using BuildingBlocks.Tenancy;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace BuildingBlocks.Web;

/// <summary>
/// Tenant: an ambient <see cref="ITenantScope"/> if one is open (jobs, seeding); else the <c>{__tenant__}</c> route
/// value (REST); else, for gRPC calls only, the <see cref="AppConstants.TenantId"/> header. REST requests never take
/// the tenant from the header (Phase 2 design, 2.4). Null outside a request and scope.
/// User: claims from the validated JWT. Outside an HTTP request the user is null and the email is "system".
/// </summary>
public sealed class CurrentTenantAndUserProvider : ICurrentTenantAndUserProvider
{
    public const string TenantRouteKey = "__tenant__";
    public const string NoEmail = "system";

    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly ITenantScope _tenantScope;

    public CurrentTenantAndUserProvider(IHttpContextAccessor httpContextAccessor, ITenantScope tenantScope)
    {
        _httpContextAccessor = httpContextAccessor;
        _tenantScope = tenantScope;
    }

    private HttpContext? Http => _httpContextAccessor.HttpContext;

    public string? GetCurrentTenantId()
    {
        if (_tenantScope.AmbientTenantId is { } ambient)
        {
            return ambient;
        }

        var http = Http;
        if (http is null)
        {
            return null;
        }

        var fromRoute = http.GetRouteValue(TenantRouteKey)?.ToString();
        if (!string.IsNullOrWhiteSpace(fromRoute))
        {
            return fromRoute.Trim();
        }

        if (!IsGrpc(http.Request))
        {
            return null;
        }
        var fromHeader = http.Request.Headers[AppConstants.TenantId].ToString();
        return string.IsNullOrWhiteSpace(fromHeader) ? null : fromHeader.Trim();
    }

    /// <summary>A gRPC call: content type application/grpc (also +proto, -web and the like).</summary>
    private static bool IsGrpc(HttpRequest request) =>
        request.ContentType?.StartsWith("application/grpc", StringComparison.OrdinalIgnoreCase) == true;

    // JwtBearer maps "sub"/"email"/"role" to the ClaimTypes URIs by default; both spellings are accepted.
    public string? GetCurrentUserId() => FirstClaim("sub", ClaimTypes.NameIdentifier);

    public string GetCurrentUserEmailOrGhost() => FirstClaim("email", ClaimTypes.Email) ?? NoEmail;

    public string? GetCurrentUserRoles()
    {
        var user = Http?.User;
        if (user is null)
        {
            return null;
        }

        var roles = user.Claims
            .Where(c => c.Type is "role" or "roles" or ClaimTypes.Role)
            .Select(c => c.Value)
            .Where(v => !string.IsNullOrWhiteSpace(v))
            .Distinct(StringComparer.Ordinal)
            .ToList();
        return roles.Count == 0 ? null : string.Join(',', roles);
    }

    private string? FirstClaim(params string[] types)
    {
        var user = Http?.User;
        if (user?.Identity?.IsAuthenticated != true)
        {
            return null;
        }

        foreach (var type in types)
        {
            var value = user.FindFirst(type)?.Value;
            if (!string.IsNullOrWhiteSpace(value))
            {
                return value;
            }
        }

        return null;
    }
}
