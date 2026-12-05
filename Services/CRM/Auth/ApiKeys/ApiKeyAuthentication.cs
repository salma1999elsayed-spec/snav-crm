using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Threading.RateLimiting;
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Auth.ApiKeys
{
    /// <summary>Claim names of an API key caller (besides "tid", "utype" = SystemIntegration and "sub" = "apikey:{id}").</summary>
    public static class ApiKeyClaims
    {
        public const string KeyId = "api_key_id";
        public const string Scope = "scope";
        public const string Origins = "api_key_origins";
        public const string RateLimit = "api_key_rpm";
        public const string Owner = "api_key_owner";
    }

    /// <summary>
    /// Authenticates <c>X-Api-Key</c>. No header: no result (other schemes decide). A request that also carries an
    /// <c>Authorization</c> header is left to the bearer scheme (one credential per request). Unknown, malformed,
    /// revoked and expired keys fail (401 InvalidApiKey). A valid key becomes a SystemIntegration caller of the key's
    /// tenant with the key's scopes; the tenant filter then checks the URL's tenant against it (403 TenantMismatch /
    /// TenantInactive).
    /// </summary>
    public sealed class ApiKeyAuthenticationHandler : AuthenticationHandler<AuthenticationSchemeOptions>
    {
        public const string SchemeName = "ApiKey";
        public const string HeaderName = "X-Api-Key";
        private const string InvalidApiKey = "InvalidApiKey";

        private readonly AuthDbContext _db;

        public ApiKeyAuthenticationHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder, AuthDbContext db)
            : base(options, logger, encoder)
        {
            _db = db;
        }

        protected override async System.Threading.Tasks.Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue(HeaderName, out var values) || !string.IsNullOrEmpty(Request.Headers.Authorization.ToString()))
            {
                return AuthenticateResult.NoResult();
            }

            var presented = values.ToString().Trim();
            var prefix = ApiKeyService.PrefixOf(presented);
            var key = prefix is null ? null : await _db.ApiKeys.AsNoTracking().FirstOrDefaultAsync(k => k.Prefix == prefix, Context.RequestAborted);
            var now = DateTime.UtcNow;
            if (key is null || !ApiKeyService.Matches(key, presented))
            {
                Logger.LogWarning("API key refused: unknown or malformed key (prefix {Prefix})", prefix ?? "none");
                return AuthenticateResult.Fail(InvalidApiKey);
            }
            if (!key.IsUsable(now))
            {
                Logger.LogWarning("API key refused: key {Prefix} is {State}", key.Prefix, key.RevokedAt is not null ? "revoked" : "expired");
                return AuthenticateResult.Fail(InvalidApiKey);
            }

            // Last used, at most once a minute per key (not a write on every request).
            if (key.LastUsedAt is null || key.LastUsedAt < now.AddMinutes(-1))
            {
                await _db.ApiKeys.Where(k => k.Id == key.Id).ExecuteUpdateAsync(s => s.SetProperty(k => k.LastUsedAt, now), Context.RequestAborted);
            }

            var claims = new List<Claim>
            {
                new(AppClaims.Subject, $"apikey:{key.Id}"),
                new(AppClaims.TenantId, key.TenantId),
                new(AppClaims.UserType, nameof(UserType.SystemIntegration)),
                new(AppClaims.Name, key.Name),
                new(ApiKeyClaims.KeyId, key.Id.ToString()),
                new(ApiKeyClaims.RateLimit, key.RateLimitPerMinute.ToString(System.Globalization.CultureInfo.InvariantCulture)),
                new(ApiKeyClaims.Owner, key.OwnerUserId),
                new(ApiKeyClaims.Origins, key.AllowedOrigins),
            };
            claims.AddRange(key.ScopeList.Select(s => new Claim(ApiKeyClaims.Scope, s)));
            var identity = new ClaimsIdentity(claims, SchemeName, AppClaims.Name, AppClaims.Role);
            return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
        }

        /// <summary>A refused key gets a problem body; without a key, the plain 401 (and the bearer challenge) stays.</summary>
        protected override async System.Threading.Tasks.Task HandleChallengeAsync(AuthenticationProperties properties)
        {
            if (!Request.Headers.ContainsKey(HeaderName) || Response.HasStarted)
            {
                await base.HandleChallengeAsync(properties);
                return;
            }
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: InvalidApiKey,
                detail: "The API key is invalid, expired or revoked.").ExecuteAsync(Context);
        }
    }

    /// <summary>
    /// Requires the request's origin to be one of the API key's allowed origins, when the key has any: the
    /// <c>Origin</c> header, else the origin of <c>Referer</c>. Missing or different: 403 OriginNotAllowed. Keys without
    /// allowed origins (server-to-server) are not checked.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
    public sealed class RequireApiKeyOriginAttribute : Attribute, IAsyncActionFilter
    {
        public System.Threading.Tasks.Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
        {
            var allowed = (context.HttpContext.User.FindFirst(ApiKeyClaims.Origins)?.Value ?? string.Empty)
                .Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (allowed.Length > 0)
            {
                var request = context.HttpContext.Request;
                var origin = ApiKeyService.NormalizeOrigin(request.Headers.Origin.ToString())
                    ?? (Uri.TryCreate(request.Headers.Referer.ToString(), UriKind.Absolute, out var referer)
                        ? ApiKeyService.NormalizeOrigin(referer.GetLeftPart(UriPartial.Authority))
                        : null);
                if (origin is null || !allowed.Contains(origin, StringComparer.OrdinalIgnoreCase))
                {
                    context.Result = new ObjectResult(new ProblemDetails
                    {
                        Status = StatusCodes.Status403Forbidden,
                        Title = "OriginNotAllowed",
                        Detail = "This API key may only be used from its allowed origins.",
                    })
                    { StatusCode = StatusCodes.Status403Forbidden };
                    return System.Threading.Tasks.Task.CompletedTask;
                }
            }
            return next();
        }
    }

    public static class ApiKeyAuthentication
    {
        /// <summary>Rate limit policy: each key's own RateLimitPerMinute, partitioned by key.</summary>
        public const string RateLimitPolicy = "api-key";

        /// <summary>CORS policy for public web forms: any origin may call (the key's allowed origins decide).</summary>
        public const string WebFormsCorsPolicy = "WebForms";

        /// <summary>The X-Api-Key scheme, one policy per scope, the per-key rate limit, the web forms CORS policy.</summary>
        public static IServiceCollection AddCrmApiKeys(this IServiceCollection services)
        {
            services.AddScoped<ApiKeyService>();
            services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, ApiKeyAuthenticationHandler>(ApiKeyAuthenticationHandler.SchemeName, null);
            services.AddAuthorization(options =>
            {
                foreach (var scope in ApiKeyScopes.All)
                {
                    options.AddPolicy(ApiKeyScopes.Policy(scope), policy => policy
                        .AddAuthenticationSchemes(ApiKeyAuthenticationHandler.SchemeName)
                        .RequireAuthenticatedUser()
                        .RequireClaim(AppClaims.UserType, nameof(UserType.SystemIntegration))
                        .RequireClaim(ApiKeyClaims.Scope, scope));
                }
            });
            services.Configure<RateLimiterOptions>(options => options.AddPolicy(RateLimitPolicy, http =>
            {
                var keyId = http.User.FindFirst(ApiKeyClaims.KeyId)?.Value;
                var limit = int.TryParse(http.User.FindFirst(ApiKeyClaims.RateLimit)?.Value, out var rpm) ? rpm : ApiKeyService.DefaultRateLimitPerMinute;
                return RateLimitPartition.GetFixedWindowLimiter($"{keyId ?? "anonymous"}:{limit}", _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = limit,
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0,
                });
            }));
            services.AddCors(options => options.AddPolicy(WebFormsCorsPolicy, policy => policy
                .AllowAnyOrigin()
                .WithMethods("POST")
                .WithHeaders("Content-Type", ApiKeyAuthenticationHandler.HeaderName)));
            return services;
        }
    }
}
