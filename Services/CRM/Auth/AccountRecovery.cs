using System.ComponentModel.DataAnnotations;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Auth
{
    /// <summary>The "AccountRecovery" section.</summary>
    public sealed class AccountRecoveryOptions
    {
        public const string SectionName = "AccountRecovery";

        /// <summary>POST /api/auth/forgot-password requests per hour per client IP (each may send an e-mail).</summary>
        public int ForgotPasswordPerHourPerIp { get; set; } = 5;

        /// <summary>Lifetime of a password reset token.</summary>
        public int ResetTokenMinutes { get; set; } = 60;
    }

    public sealed record ForgotPasswordRequest(string? Email);

    /// <summary>Body of /reset-password (reset token) and /accept-invite (invitation token).</summary>
    public sealed record SetPasswordRequest(string? UserId, string? Token, string? Password);

    /// <summary>Password reset tokens: data-protection based like the others, but short-lived.</summary>
    public sealed class PasswordResetTokenProviderOptions : DataProtectionTokenProviderOptions
    {
    }

    public sealed class PasswordResetTokenProvider : DataProtectorTokenProvider<AppUser>
    {
        public const string ProviderName = "PasswordReset";

        public PasswordResetTokenProvider(IDataProtectionProvider dataProtectionProvider,
            IOptions<PasswordResetTokenProviderOptions> options, ILogger<DataProtectorTokenProvider<AppUser>> logger)
            : base(dataProtectionProvider, options, logger)
        {
        }
    }

    /// <summary>
    /// Setting a password without the current one: accepting a portal invitation (first password, confirms the
    /// e-mail) and forgot/reset password. Tokens are Identity's: tied to the user's security stamp, so each one works
    /// once (setting the password changes the stamp) and resending an invitation voids the previous one.
    /// </summary>
    public sealed class AccountRecoveryService
    {
        /// <summary>Token purpose of portal invitations (default data-protection provider, 24 hours).</summary>
        public const string PortalInvitationPurpose = "PortalInvitation";

        private readonly UserManager<AppUser> _users;
        private readonly AuthDbContext _db;
        private readonly IAccountEmailSender _emails;
        private readonly ILogger<AccountRecoveryService> _logger;

        public AccountRecoveryService(UserManager<AppUser> users, AuthDbContext db, IAccountEmailSender emails, ILogger<AccountRecoveryService> logger)
        {
            _users = users;
            _db = db;
            _emails = emails;
            _logger = logger;
        }

        public System.Threading.Tasks.Task<string> GenerateInvitationTokenAsync(AppUser user) =>
            _users.GenerateUserTokenAsync(user, TokenOptions.DefaultProvider, PortalInvitationPurpose);

        /// <summary>
        /// Sends a reset e-mail when the address belongs to a user with a confirmed e-mail. The caller always gets the
        /// same answer (202), whether or not anything was sent, so it cannot tell which addresses have accounts.
        /// </summary>
        public async System.Threading.Tasks.Task ForgotPasswordAsync(string? email, CancellationToken ct)
        {
            email = email?.Trim();
            var user = string.IsNullOrEmpty(email) || email.Length > 256 || !new EmailAddressAttribute().IsValid(email)
                ? null
                : await _users.FindByEmailAsync(email);
            if (user is null || !user.EmailConfirmed)
            {
                // Unconfirmed: a pending portal invitation (staff resend it) or a workspace owner who has not confirmed.
                _logger.LogInformation("Password reset requested for an unknown or unconfirmed address; nothing sent");
                return;
            }
            try
            {
                var token = await _users.GeneratePasswordResetTokenAsync(user);
                await _emails.SendPasswordResetAsync(user, token, ct);
                _logger.LogInformation("Password reset e-mail sent to user {UserId}", user.Id);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Password reset e-mail for user {UserId} failed", user.Id); // same answer to the caller
            }
        }

        /// <summary>
        /// Sets a new password with a reset token, against the full password policy, and ends every sign-in of the user
        /// (all refresh tokens are revoked; access tokens run out on their own).
        /// </summary>
        public async System.Threading.Tasks.Task<IResult> ResetPasswordAsync(SetPasswordRequest request, CancellationToken ct)
        {
            if (string.IsNullOrEmpty(request.Password)) return PasswordRequired();
            var user = await FindAsync(request.UserId, request.Token);
            if (user is null) return InvalidToken("InvalidResetToken", "The reset link is invalid or has expired.");

            var result = await _users.ResetPasswordAsync(user, request.Token!.Trim(), request.Password);
            if (!result.Succeeded)
            {
                return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken))
                    ? InvalidToken("InvalidResetToken", "The reset link is invalid or has expired.")
                    : PasswordErrors(result);
            }
            await _users.ResetAccessFailedCountAsync(user);
            var now = DateTime.UtcNow;
            var revoked = await _db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now).SetProperty(t => t.RevokedReason, RefreshTokenRevokeReasons.PasswordReset), ct);
            _logger.LogInformation("Password reset for user {UserId}; {Count} refresh token(s) revoked", user.Id, revoked);
            return Results.NoContent();
        }

        /// <summary>
        /// Accepts a portal invitation: sets the first password (full policy) and confirms the e-mail, which activates
        /// portal access. The user then signs in with POST /api/auth/login.
        /// </summary>
        public async System.Threading.Tasks.Task<IResult> AcceptInvitationAsync(SetPasswordRequest request, CancellationToken ct)
        {
            if (string.IsNullOrEmpty(request.Password)) return PasswordRequired();
            var user = await FindAsync(request.UserId, request.Token);
            // Only a portal user who has not accepted yet (a password means it was accepted: the token is spent too).
            if (user is null || user.UserType != UserType.PortalCustomer || user.PasswordHash is not null
                || !await _users.VerifyUserTokenAsync(user, TokenOptions.DefaultProvider, PortalInvitationPurpose, request.Token!.Trim()))
            {
                return InvalidToken("InvalidInvitation", "The invitation link is invalid or has expired.");
            }

            user.EmailConfirmed = true; // saved with the password, or not at all
            var result = await _users.AddPasswordAsync(user, request.Password);
            if (!result.Succeeded) return PasswordErrors(result);
            _logger.LogInformation("Portal invitation accepted by user {UserId} (contact {ContactId})", user.Id, user.ContactId);
            return Results.Json(new { status = "Active", userId = user.Id, email = user.Email, tenantId = user.TenantId });
        }

        private async System.Threading.Tasks.Task<AppUser?> FindAsync(string? userId, string? token) =>
            string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(token) || userId.Length > 64 || token.Length > 2048
                ? null
                : await _users.FindByIdAsync(userId.Trim());

        private static IResult PasswordRequired() =>
            Results.ValidationProblem(new Dictionary<string, string[]> { ["password"] = new[] { "A password is required." } });

        private static IResult PasswordErrors(IdentityResult result) =>
            Results.ValidationProblem(new Dictionary<string, string[]> { ["password"] = result.Errors.Select(e => e.Description).ToArray() });

        private static IResult InvalidToken(string title, string detail) =>
            Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: title, detail: detail);
    }

    public static class AccountRecoveryEndpoints
    {
        public const string ForgotPasswordRateLimitPolicy = "forgot-password";

        /// <summary>The service, its settings, the short-lived reset token provider and the forgot-password limit.</summary>
        public static IServiceCollection AddCrmAccountRecovery(this IServiceCollection services, IConfiguration configuration)
        {
            services.AddOptions<AccountRecoveryOptions>()
                .Bind(configuration.GetSection(AccountRecoveryOptions.SectionName))
                .Validate(o => o.ForgotPasswordPerHourPerIp > 0 && o.ResetTokenMinutes is > 0 and <= 1440,
                    $"{AccountRecoveryOptions.SectionName}: ForgotPasswordPerHourPerIp must be positive and ResetTokenMinutes 1-1440.")
                .ValidateOnStart();
            services.AddScoped<AccountRecoveryService>();

            services.AddTransient<PasswordResetTokenProvider>();
            services.AddOptions<PasswordResetTokenProviderOptions>().Configure<IOptions<AccountRecoveryOptions>>((o, recovery) =>
            {
                o.Name = PasswordResetTokenProvider.ProviderName;
                o.TokenLifespan = TimeSpan.FromMinutes(recovery.Value.ResetTokenMinutes);
            });
            services.Configure<IdentityOptions>(o =>
            {
                o.Tokens.ProviderMap[PasswordResetTokenProvider.ProviderName] = new TokenProviderDescriptor(typeof(PasswordResetTokenProvider));
                o.Tokens.PasswordResetTokenProvider = PasswordResetTokenProvider.ProviderName;
            });

            services.Configure<RateLimiterOptions>(options => options.AddPolicy(ForgotPasswordRateLimitPolicy, http =>
                RateLimitPartition.GetFixedWindowLimiter(
                    http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = http.RequestServices.GetRequiredService<IOptions<AccountRecoveryOptions>>().Value.ForgotPasswordPerHourPerIp,
                        Window = TimeSpan.FromHours(1),
                        QueueLimit = 0,
                    })));
            return services;
        }

        /// <summary>
        /// <c>POST /api/auth/forgot-password</c> <c>{ email }</c> → always 202; <c>/reset-password</c>
        /// <c>{ userId, token, password }</c> → 204; <c>/accept-invite</c> <c>{ userId, token, password }</c> → 200.
        /// Anonymous and rate limited per IP (forgot-password per hour, the others with sign-in's limit).
        /// </summary>
        public static void MapCrmAccountRecoveryEndpoints(this WebApplication app)
        {
            app.MapPost("/api/auth/forgot-password", async (ForgotPasswordRequest? body, AccountRecoveryService recovery, HttpContext http, CancellationToken ct) =>
                {
                    await recovery.ForgotPasswordAsync(body?.Email, ct);
                    NoStore(http);
                    return Results.Json(new { message = "If the address has an account, a reset link has been sent to it." },
                        statusCode: StatusCodes.Status202Accepted);
                })
                .AllowAnonymous()
                .RequireRateLimiting(ForgotPasswordRateLimitPolicy)
                .WithTags("Auth")
                .WithName("ForgotPassword")
                .WithDescription("Sends a password reset link if the address has an account; the answer is the same either way.");

            app.MapPost("/api/auth/reset-password", async (SetPasswordRequest? body, AccountRecoveryService recovery, HttpContext http, CancellationToken ct) =>
                {
                    NoStore(http);
                    return await recovery.ResetPasswordAsync(body ?? new SetPasswordRequest(null, null, null), ct);
                })
                .AllowAnonymous()
                .RequireRateLimiting(SignInEndpoints.RateLimitPolicy)
                .WithTags("Auth")
                .WithName("ResetPassword")
                .WithDescription("Sets a new password with a reset token and ends all of the user's sign-ins.");

            app.MapPost("/api/auth/accept-invite", async (SetPasswordRequest? body, AccountRecoveryService recovery, HttpContext http, CancellationToken ct) =>
                {
                    NoStore(http);
                    return await recovery.AcceptInvitationAsync(body ?? new SetPasswordRequest(null, null, null), ct);
                })
                .AllowAnonymous()
                .RequireRateLimiting(SignInEndpoints.RateLimitPolicy)
                .WithTags("Auth")
                .WithName("AcceptPortalInvitation")
                .WithDescription("Accepts a portal invitation: sets the first password and activates portal access.");
        }

        private static void NoStore(HttpContext http)
        {
            http.Response.Headers.CacheControl = "no-store";
            http.Response.Headers.Pragma = "no-cache";
        }
    }
}
