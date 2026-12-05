using System.Security.Claims;
using BuildingBlocks.Core;
using BuildingBlocks.Web;

namespace CRM.Audit
{
    /// <summary>Who did it, and from where: what an audit row records about the actor.</summary>
    public sealed record AuditActor(string Type, string? Id, string? Email, string? Name, string? IpAddress, string? CorrelationId)
    {
        /// <summary>No request at all (background jobs, startup).</summary>
        public static readonly AuditActor NoRequest = new(AuditActorTypes.System, null, null, null, null, null);
    }

    public interface IAuditContext
    {
        /// <summary>The signed-in caller of the current request (System when there is none, with the request's IP).</summary>
        AuditActor Current();

        /// <summary>A given user as actor, with the current request's IP and correlation id (sign-in, before any token).</summary>
        AuditActor ForUser(string userId, string userType, string? email, string? name);
    }

    /// <summary>
    /// An actor that replaces the signed-in caller for the code below <see cref="Begin"/> (flows with the async call,
    /// into new DI scopes too): what a workflow rule changes is audited as the rule (System, <c>workflow:{ruleId}</c>).
    /// </summary>
    public static class AuditActorOverride
    {
        private static readonly AsyncLocal<AuditActor?> Actor = new();

        public static AuditActor? Current => Actor.Value;

        public static IDisposable Begin(AuditActor actor)
        {
            var previous = Actor.Value;
            Actor.Value = actor;
            return new Restore(previous);
        }

        private sealed class Restore : IDisposable
        {
            private readonly AuditActor? _previous;
            public Restore(AuditActor? previous) => _previous = previous;
            public void Dispose() => Actor.Value = _previous;
        }
    }

    /// <summary>Reads the actor from the validated token's claims and the connection.</summary>
    public sealed class HttpAuditContext : IAuditContext
    {
        private const int MaxClaimLength = 250;
        private const int MaxCorrelationLength = 128;

        private readonly IHttpContextAccessor _http;

        public HttpAuditContext(IHttpContextAccessor http) => _http = http;

        public AuditActor Current()
        {
            var http = _http.HttpContext;
            if (AuditActorOverride.Current is { } automated)
            {
                // A workflow rule acting (inside someone's request or a delivery): the rule is the actor, the request's
                // IP and correlation id are kept.
                return http is null ? automated : automated with { IpAddress = Ip(http), CorrelationId = Correlation(http) };
            }
            if (http is null)
            {
                return AuditActor.NoRequest;
            }

            var user = http.User;
            var id = user.Identity?.IsAuthenticated == true ? Claim(user, AppClaims.Subject, ClaimTypes.NameIdentifier) : null;
            if (id is null)
            {
                return AuditActor.NoRequest with { IpAddress = Ip(http), CorrelationId = Correlation(http) };
            }

            return new AuditActor(TypeOf(Claim(user, AppClaims.UserType)), id,
                Claim(user, AppClaims.Email, ClaimTypes.Email), Claim(user, AppClaims.Name, ClaimTypes.Name),
                Ip(http), Correlation(http));
        }

        public AuditActor ForUser(string userId, string userType, string? email, string? name)
        {
            var http = _http.HttpContext;
            return new AuditActor(TypeOf(userType), Clip(userId, MaxClaimLength), Clip(email, MaxClaimLength),
                Clip(name, MaxClaimLength), http is null ? null : Ip(http), http is null ? null : Correlation(http));
        }

        /// <summary>The token's user type (CRM.Auth.UserType names) as an actor type.</summary>
        public static string TypeOf(string? userType) => userType switch
        {
            "PortalCustomer" => AuditActorTypes.Portal,
            "SystemIntegration" => AuditActorTypes.ApiKey,
            _ => AuditActorTypes.User,
        };

        private static string? Claim(ClaimsPrincipal user, params string[] types)
        {
            foreach (var type in types)
            {
                var value = user.FindFirst(type)?.Value;
                if (!string.IsNullOrWhiteSpace(value))
                {
                    return Clip(value, MaxClaimLength);
                }
            }
            return null;
        }

        private static string? Ip(HttpContext http)
        {
            var ip = http.Connection.RemoteIpAddress;
            if (ip is null)
            {
                return null;
            }
            return (ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip).ToString();
        }

        private static string? Correlation(HttpContext http) =>
            Clip(http.Request.Headers[AppConstants.CorrelationId].ToString(), MaxCorrelationLength);

        private static string? Clip(string? value, int max)
        {
            var text = value?.Trim();
            if (string.IsNullOrEmpty(text)) return null;
            return text.Length > max ? text[..max] : text;
        }
    }
}
