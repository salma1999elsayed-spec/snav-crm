using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using BuildingBlocks.Tenancy;
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace CRM.Auth
{
    /// <summary>Sign-in settings, from the "Authentication" section (next to the access token settings).</summary>
    public sealed class SignInOptions
    {
        public const string SectionName = "Authentication";

        /// <summary>Lifetime of one refresh token; each refresh gives a new one (sliding).</summary>
        public int RefreshTokenDays { get; set; } = 14;

        /// <summary>Absolute lifetime of a sign-in: refreshing never extends past it.</summary>
        public int SessionMaxDays { get; set; } = 30;

        /// <summary>Requests per minute per client IP to /api/auth/* (login, refresh, logout together).</summary>
        public int AuthRequestsPerMinute { get; set; } = 10;

        /// <summary>
        /// The refresh cookie (<c>mycrm_rt</c>, cookie transport) is <c>Secure</c>. Only Development may turn it off
        /// (plain-HTTP local runs); elsewhere the app refuses to start with false.
        /// </summary>
        public bool RefreshCookieSecure { get; set; } = true;
    }

    public sealed record LoginRequest(string? Email, string? Password);

    public sealed record RefreshRequest(string? RefreshToken);

    public sealed record TokenPairResponse(string AccessToken, string TokenType, DateTime ExpiresAtUtc,
        string RefreshToken, DateTime RefreshTokenExpiresAtUtc, string UserId, string TenantId, string UserType);

    /// <summary>
    /// The body of login/refresh in cookie transport: the same as <see cref="TokenPairResponse"/> without the refresh
    /// token, which travels only in the <c>mycrm_rt</c> cookie.
    /// </summary>
    public sealed record AccessTokenResponse(string AccessToken, string TokenType, DateTime ExpiresAtUtc,
        DateTime RefreshTokenExpiresAtUtc, string UserId, string TenantId, string UserType)
    {
        public static AccessTokenResponse From(TokenPairResponse pair) => new(pair.AccessToken, pair.TokenType,
            pair.ExpiresAtUtc, pair.RefreshTokenExpiresAtUtc, pair.UserId, pair.TenantId, pair.UserType);
    }

    /// <summary>A sign-in result: tokens, or the problem to answer with.</summary>
    public sealed record SignInOutcome(TokenPairResponse? Tokens, int Status, string? Title, string? Detail)
    {
        public static SignInOutcome Ok(TokenPairResponse tokens) => new(tokens, StatusCodes.Status200OK, null, null);

        public static SignInOutcome Fail(int status, string title, string detail) => new(null, status, title, detail);
    }

    /// <summary>
    /// Password sign-in, refresh-token rotation and sign-out. Failures never say which part was wrong (unknown e-mail,
    /// wrong password and locked account all give the same 401), and an unknown e-mail costs the same password-hash
    /// work as a known one.
    /// </summary>
    public sealed class SignInService
    {
        private const string InvalidCredentials = "InvalidCredentials";
        private const string InvalidRefreshToken = "InvalidRefreshToken";
        private const int MaxTokenLength = 128;

        private static readonly Lazy<string> DummyHash = new(() => new PasswordHasher<AppUser>().HashPassword(new AppUser(), Guid.NewGuid().ToString()));

        private readonly UserManager<AppUser> _users;
        private readonly AuthDbContext _db;
        private readonly IJwtTokenIssuer _issuer;
        private readonly ITenantRegistry _tenants;
        private readonly IPasswordHasher<AppUser> _hasher;
        private readonly SignInOptions _options;
        private readonly CRM.Audit.IAuditWriter _audit;
        private readonly CRM.Audit.IAuditContext _auditContext;
        private readonly ILogger<SignInService> _logger;

        public SignInService(UserManager<AppUser> users, AuthDbContext db, IJwtTokenIssuer issuer, ITenantRegistry tenants,
            IPasswordHasher<AppUser> hasher, IOptions<SignInOptions> options, CRM.Audit.IAuditWriter audit,
            CRM.Audit.IAuditContext auditContext, ILogger<SignInService> logger)
        {
            _users = users;
            _db = db;
            _issuer = issuer;
            _tenants = tenants;
            _hasher = hasher;
            _options = options.Value;
            _audit = audit;
            _auditContext = auditContext;
            _logger = logger;
        }

        /// <summary>Why a known user's sign-in failed (the "Reason" of a LoginFailed audit row).</summary>
        public static class LoginFailureReasons
        {
            public const string WrongPassword = "WrongPassword";
            public const string LockedOut = "LockedOut";
            public const string TenantInactive = "TenantInactive";
        }

        public async System.Threading.Tasks.Task<SignInOutcome> LoginAsync(string email, string password, string? ip, CancellationToken ct)
        {
            var user = await _users.FindByEmailAsync(email.Trim());
            if (user is null)
            {
                _hasher.VerifyHashedPassword(new AppUser(), DummyHash.Value, password); // same cost as a real check
                _logger.LogInformation("Sign-in failed: unknown e-mail");
                return BadCredentials();
            }
            if (await _users.IsLockedOutAsync(user))
            {
                _logger.LogWarning("Sign-in refused: user {UserId} is locked out", user.Id);
                await AuditLoginFailedAsync(user, LoginFailureReasons.LockedOut, lockedNow: false, ct);
                return BadCredentials();
            }
            if (!await _users.CheckPasswordAsync(user, password))
            {
                await _users.AccessFailedAsync(user); // locks the account after Lockout.MaxFailedAccessAttempts
                _logger.LogWarning("Sign-in failed: wrong password for user {UserId}", user.Id);
                await AuditLoginFailedAsync(user, LoginFailureReasons.WrongPassword, await _users.IsLockedOutAsync(user), ct);
                return BadCredentials();
            }
            await _users.ResetAccessFailedCountAsync(user);

            if ((await _tenants.FindAsync(user.TenantId, ct))?.IsActive != true)
            {
                _logger.LogWarning("Sign-in refused: tenant {TenantId} of user {UserId} is not active", user.TenantId, user.Id);
                await AuditLoginFailedAsync(user, LoginFailureReasons.TenantInactive, lockedNow: false, ct);
                return TenantInactive();
            }

            var now = DateTime.UtcNow;
            var tokens = await IssueAsync(user, Guid.NewGuid(), Guid.NewGuid(), now.AddDays(_options.SessionMaxDays), ip, ct);
            _logger.LogInformation("Signed in user {UserId} (tenant {TenantId})", user.Id, user.TenantId);
            await AuditAsync(user, CRM.Audit.AuditActions.Login, null, ct);
            return SignInOutcome.Ok(tokens);
        }

        private System.Threading.Tasks.Task AuditLoginFailedAsync(AppUser user, string reason, bool lockedNow, CancellationToken ct)
        {
            var changes = new List<CRM.Audit.AuditChange> { new("Reason", null, reason) };
            if (lockedNow)
            {
                changes.Add(new("LockedOut", null, "true")); // this attempt locked the account
            }
            return AuditAsync(user, CRM.Audit.AuditActions.LoginFailed, changes, ct);
        }

        /// <summary>
        /// A sign-in event in the user's own tenant's audit log. Only for a tenant that exists (an unknown tenant has no
        /// log); unknown e-mails are never audited (no tenant either), only logged.
        /// </summary>
        private async System.Threading.Tasks.Task AuditAsync(AppUser user, string action,
            IReadOnlyCollection<CRM.Audit.AuditChange>? changes, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(user.TenantId) || await _tenants.FindAsync(user.TenantId, ct) is null)
            {
                return;
            }
            var actor = _auditContext.ForUser(user.Id, user.UserType.ToString(), user.Email, user.DisplayName);
            await _audit.WriteAsync(user.TenantId, action, actor, changes, ct);
        }

        public async System.Threading.Tasks.Task<SignInOutcome> RefreshAsync(string token, string? ip, CancellationToken ct)
        {
            var current = await FindAsync(token, ct);
            if (current is null)
            {
                return BadRefreshToken();
            }

            var now = DateTime.UtcNow;
            if (current.RevokedAt is not null)
            {
                if (current.RevokedReason == RefreshTokenRevokeReasons.Rotated)
                {
                    // An old token came back: someone else holds a copy. End the whole sign-in.
                    await RevokeSessionAsync(current.SessionId, RefreshTokenRevokeReasons.ReuseDetected, ct);
                    _logger.LogWarning("Refresh token reuse for user {UserId}: session {SessionId} revoked", current.UserId, current.SessionId);
                }
                return BadRefreshToken();
            }
            if (current.ExpiresAt <= now)
            {
                return BadRefreshToken();
            }

            var user = await _users.FindByIdAsync(current.UserId);
            if (user is null || await _users.IsLockedOutAsync(user))
            {
                await RevokeSessionAsync(current.SessionId, RefreshTokenRevokeReasons.UserUnavailable, ct);
                return BadRefreshToken();
            }
            if ((await _tenants.FindAsync(user.TenantId, ct))?.IsActive != true)
            {
                return TenantInactive();
            }

            await using var transaction = await _db.Database.BeginTransactionAsync(ct);
            var nextId = Guid.NewGuid();
            // Claim the token atomically: of two refreshes with the same token, only one gets it; the other one is
            // treated as reuse.
            var claimed = await _db.RefreshTokens
                .Where(t => t.Id == current.Id && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(t => t.RevokedAt, now)
                    .SetProperty(t => t.RevokedReason, RefreshTokenRevokeReasons.Rotated)
                    .SetProperty(t => t.ReplacedById, nextId), ct);
            if (claimed == 0)
            {
                await transaction.RollbackAsync(ct);
                await RevokeSessionAsync(current.SessionId, RefreshTokenRevokeReasons.ReuseDetected, ct);
                _logger.LogWarning("Concurrent refresh for user {UserId}: session {SessionId} revoked", current.UserId, current.SessionId);
                return BadRefreshToken();
            }

            var tokens = await IssueAsync(user, nextId, current.SessionId, current.SessionExpiresAt, ip, ct);
            await transaction.CommitAsync(ct);
            return SignInOutcome.Ok(tokens);
        }

        /// <summary>Ends the sign-in the refresh token belongs to. Unknown tokens are ignored (no oracle).</summary>
        public async System.Threading.Tasks.Task LogoutAsync(string token, CancellationToken ct)
        {
            var current = await FindAsync(token, ct);
            if (current is not null)
            {
                var ended = await RevokeSessionAsync(current.SessionId, RefreshTokenRevokeReasons.Logout, ct);
                _logger.LogInformation("Signed out user {UserId} (session {SessionId})", current.UserId, current.SessionId);
                // Audited once, when it really ended a sign-in (not for a session that was already over).
                if (ended > 0 && await _users.FindByIdAsync(current.UserId) is { } user)
                {
                    await AuditAsync(user, CRM.Audit.AuditActions.Logout, null, ct);
                }
            }
        }

        public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

        private async System.Threading.Tasks.Task<RefreshToken?> FindAsync(string token, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(token) || token.Length > MaxTokenLength)
            {
                return null;
            }
            var hash = Hash(token.Trim());
            return await _db.RefreshTokens.AsNoTracking().FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        }

        private System.Threading.Tasks.Task<int> RevokeSessionAsync(Guid sessionId, string reason, CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            return _db.RefreshTokens
                .Where(t => t.SessionId == sessionId && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now).SetProperty(t => t.RevokedReason, reason), ct);
        }

        private async System.Threading.Tasks.Task<TokenPairResponse> IssueAsync(AppUser user, Guid tokenId, Guid sessionId,
            DateTime sessionExpiresAt, string? ip, CancellationToken ct)
        {
            var roles = await _users.GetRolesAsync(user); // re-read on every refresh: role changes apply within one access token lifetime
            var access = _issuer.Issue(new TokenSubject(user.Id, user.TenantId, user.UserType.ToString(), user.Email,
                user.DisplayName, roles.ToList()));

            var now = DateTime.UtcNow;
            var refresh = Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
            var expires = new[] { now.AddDays(_options.RefreshTokenDays), sessionExpiresAt }.Min();
            _db.RefreshTokens.Add(new RefreshToken
            {
                Id = tokenId,
                UserId = user.Id,
                TokenHash = Hash(refresh),
                SessionId = sessionId,
                CreatedAt = now,
                ExpiresAt = expires,
                SessionExpiresAt = sessionExpiresAt,
                CreatedByIp = ip,
            });
            await _db.SaveChangesAsync(ct);

            return new TokenPairResponse(access.AccessToken, "Bearer", access.ExpiresAtUtc, refresh, expires, user.Id,
                user.TenantId, user.UserType.ToString());
        }

        private static SignInOutcome BadCredentials() => SignInOutcome.Fail(StatusCodes.Status401Unauthorized,
            InvalidCredentials, "The e-mail or password is incorrect, or the account is locked.");

        private static SignInOutcome BadRefreshToken() => SignInOutcome.Fail(StatusCodes.Status401Unauthorized,
            InvalidRefreshToken, "The refresh token is invalid, expired or revoked. Sign in again.");

        private static SignInOutcome TenantInactive() => SignInOutcome.Fail(StatusCodes.Status403Forbidden,
            "TenantInactive", "The account's workspace is not active.");
    }

    public static class SignInEndpoints
    {
        public const string RateLimitPolicy = "auth";

        /// <summary>The sign-in service, its settings and the per-IP rate limit of /api/auth/*.</summary>
        public static IServiceCollection AddCrmSignIn(this IServiceCollection services, IConfiguration configuration)
        {
            services.AddOptions<SignInOptions>()
                .Bind(configuration.GetSection(SignInOptions.SectionName))
                .Validate(o => o.RefreshTokenDays is > 0 and <= 90 && o.SessionMaxDays >= o.RefreshTokenDays && o.SessionMaxDays <= 365,
                    $"{SignInOptions.SectionName}: RefreshTokenDays must be 1-90 and SessionMaxDays between it and 365.")
                .Validate(o => o.AuthRequestsPerMinute > 0, $"{SignInOptions.SectionName}:AuthRequestsPerMinute must be positive.")
                .Validate<IHostEnvironment>((o, env) => o.RefreshCookieSecure || env.IsDevelopment(),
                    $"{SignInOptions.SectionName}:RefreshCookieSecure may be false only in Development.")
                .ValidateOnStart();
            services.AddScoped<SignInService>();

            services.AddRateLimiter(options =>
            {
                options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
                options.OnRejected = async (context, ct) =>
                {
                    context.HttpContext.Response.Headers.RetryAfter = "60";
                    await Results.Problem(statusCode: StatusCodes.Status429TooManyRequests, title: "TooManyRequests",
                        detail: "Too many sign-in requests. Try again in a minute.").ExecuteAsync(context.HttpContext);
                };
                // Per client IP. Behind a proxy, configure forwarded headers so this is the caller's address.
                options.AddPolicy(RateLimitPolicy, http => RateLimitPartition.GetFixedWindowLimiter(
                    http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = http.RequestServices.GetRequiredService<IOptions<SignInOptions>>().Value.AuthRequestsPerMinute,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                    }));
            });
            return services;
        }

        /// <summary>Request header that opts a login/refresh/logout call into the refresh cookie; its value is "cookie".</summary>
        public const string TransportHeader = "X-Auth-Transport";

        /// <summary>The HttpOnly refresh cookie of cookie transport.</summary>
        public const string RefreshCookieName = "mycrm_rt";

        /// <summary>The cookie is sent only to the sign-in endpoints, never to the rest of the API.</summary>
        public const string RefreshCookiePath = "/api/auth";

        /// <summary>
        /// <c>POST /api/auth/login</c> <c>{ email, password }</c>, <c>/refresh</c> <c>{ refreshToken }</c> → access token
        /// and a new refresh token; <c>/logout</c> <c>{ refreshToken }</c> → 204. Anonymous (they are how a caller gets a
        /// token) and rate limited.
        /// <para>
        /// Two transports for the refresh token. By default it travels in the JSON bodies (mobile apps, scripts,
        /// Postman), and the <c>mycrm_rt</c> cookie is ignored. With <c>X-Auth-Transport: cookie</c> (browsers) it travels
        /// only in <c>mycrm_rt</c> (HttpOnly, SameSite=Strict, Path=/api/auth, Secure unless turned off in Development):
        /// <list type="bullet">
        /// <item>login and refresh set it, and their body leaves the refresh token out (<see cref="AccessTokenResponse"/>);</item>
        /// <item>refresh and logout read it, falling back to a body token, so a client can move a stored token over;</item>
        /// <item>a refused refresh (401) and logout clear it.</item>
        /// </list>
        /// A cross-site page cannot send the custom header without a CORS preflight, which only the configured origins pass.
        /// </para>
        /// </summary>
        public static void MapCrmSignInEndpoints(this WebApplication app)
        {
            var auth = app.MapGroup("/api/auth").AllowAnonymous().RequireRateLimiting(RateLimitPolicy).WithTags("Auth");

            auth.MapPost("/login", async (LoginRequest? body, SignInService signIn, HttpContext http, CancellationToken ct) =>
                {
                    var errors = new Dictionary<string, string[]>();
                    if (string.IsNullOrWhiteSpace(body?.Email)) errors["email"] = new[] { "E-mail is required." };
                    if (string.IsNullOrEmpty(body?.Password)) errors["password"] = new[] { "Password is required." };
                    if (errors.Count > 0) return Results.ValidationProblem(errors);
                    return ToResult(await signIn.LoginAsync(body!.Email!, body.Password!, ClientIp(http), ct), http, clearCookieOn401: false);
                })
                .WithName("Login")
                .WithDescription("Signs in with e-mail and password: an access token and a refresh token (or, with X-Auth-Transport: cookie, the mycrm_rt cookie).");

            auth.MapPost("/refresh", async (RefreshRequest? body, SignInService signIn, HttpContext http, CancellationToken ct) =>
                    ToResult(await signIn.RefreshAsync(RefreshTokenOf(http, body), ClientIp(http), ct), http, clearCookieOn401: true))
                .WithName("RefreshToken")
                .WithDescription("Swaps a refresh token (body, or with X-Auth-Transport: cookie the mycrm_rt cookie) for a new access token and a new refresh token; the old one stops working.");

            auth.MapPost("/logout", async (RefreshRequest? body, SignInService signIn, HttpContext http, CancellationToken ct) =>
                {
                    await signIn.LogoutAsync(RefreshTokenOf(http, body), ct);
                    if (IsCookieTransport(http))
                    {
                        ClearRefreshCookie(http);
                    }
                    return Results.NoContent();
                })
                .WithName("Logout")
                .WithDescription("Ends the sign-in of this refresh token (all its refresh tokens); with X-Auth-Transport: cookie also clears mycrm_rt. Access tokens run out on their own.");
        }

        /// <summary>Whether the call asked for cookie transport (<c>X-Auth-Transport: cookie</c>).</summary>
        public static bool IsCookieTransport(HttpContext http) =>
            string.Equals(http.Request.Headers[TransportHeader].ToString().Trim(), "cookie", StringComparison.OrdinalIgnoreCase);

        /// <summary>Cookie transport: the cookie, else the body. Body transport: the body only (the cookie is ignored).</summary>
        private static string RefreshTokenOf(HttpContext http, RefreshRequest? body)
        {
            if (IsCookieTransport(http) && http.Request.Cookies.TryGetValue(RefreshCookieName, out var cookie) && !string.IsNullOrWhiteSpace(cookie))
            {
                return cookie;
            }
            return body?.RefreshToken ?? string.Empty;
        }

        private static IResult ToResult(SignInOutcome outcome, HttpContext http, bool clearCookieOn401)
        {
            http.Response.Headers.CacheControl = "no-store";
            http.Response.Headers.Pragma = "no-cache";
            var cookieTransport = IsCookieTransport(http);
            if (outcome.Tokens is { } tokens)
            {
                if (!cookieTransport)
                {
                    return Results.Json(tokens);
                }
                http.Response.Cookies.Append(RefreshCookieName, tokens.RefreshToken,
                    RefreshCookie(http, new DateTimeOffset(DateTime.SpecifyKind(tokens.RefreshTokenExpiresAtUtc, DateTimeKind.Utc))));
                return Results.Json(AccessTokenResponse.From(tokens));
            }
            if (cookieTransport && clearCookieOn401 && outcome.Status == StatusCodes.Status401Unauthorized)
            {
                ClearRefreshCookie(http); // expired, revoked or reused: nothing left to resume
            }
            return Results.Problem(statusCode: outcome.Status, title: outcome.Title, detail: outcome.Detail);
        }

        private static CookieOptions RefreshCookie(HttpContext http, DateTimeOffset? expires) => new()
        {
            HttpOnly = true,
            Secure = http.RequestServices.GetRequiredService<IOptions<SignInOptions>>().Value.RefreshCookieSecure,
            SameSite = SameSiteMode.Strict,
            Path = RefreshCookiePath,
            Expires = expires,
            IsEssential = true,
        };

        private static void ClearRefreshCookie(HttpContext http) =>
            http.Response.Cookies.Delete(RefreshCookieName, RefreshCookie(http, expires: null));

        private static string? ClientIp(HttpContext http) => http.Connection.RemoteIpAddress?.ToString();
    }
}
