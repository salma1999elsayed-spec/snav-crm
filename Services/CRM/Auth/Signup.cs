using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using BuildingBlocks.Tenancy;
using CRM.Tenants;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Options;

namespace CRM.Auth
{
    /// <summary>The "Signup" section.</summary>
    public sealed class SignupOptions
    {
        public const string SectionName = "Signup";

        /// <summary>Off: POST /api/auth/signup answers 404.</summary>
        public bool Enabled { get; set; } = true;

        /// <summary>Signups per hour per client IP.</summary>
        public int PerHourPerIp { get; set; } = 5;

        /// <summary>The plan a new workspace starts on.</summary>
        public string Plan { get; set; } = "trial";
    }

    public sealed record SignupRequest(string? CompanyName, string? Slug, string? Email, string? Password, string? DisplayName);

    public sealed record ConfirmEmailRequest(string? UserId, string? Token);

    /// <summary>
    /// Development only: what the confirmation e-mail carries (POST /api/auth/confirm-email), so a local sign-up can be
    /// confirmed from the sign-up page without reading the log.
    /// </summary>
    public sealed record DevConfirmation(string UserId, string Token);

    /// <summary>The 202 of a sign-up. <see cref="DevConfirmation"/> is only ever set in Development, for a new workspace.</summary>
    public sealed record SignupAccepted(string Status, string Message,
        [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
        DevConfirmation? DevConfirmation = null);

    /// <summary>
    /// The account e-mails of sign-up. There is no mail transport yet (CRM mail goes through integration events);
    /// <see cref="LoggingAccountEmailSender"/> stands in.
    /// </summary>
    public interface IAccountEmailSender
    {
        /// <summary>Asks the new owner to confirm their e-mail: POST /api/auth/confirm-email { userId, token }.</summary>
        System.Threading.Tasks.Task SendSignupConfirmationAsync(AppUser user, TenantInfo tenant, string token, CancellationToken cancellationToken);

        /// <summary>Someone tried to sign up with an address that already has an account (told to its owner, not the caller).</summary>
        System.Threading.Tasks.Task SendSignupForExistingAccountAsync(AppUser existing, CancellationToken cancellationToken);

        /// <summary>Invites a contact to the customer portal: POST /api/auth/accept-invite { userId, token, password }.</summary>
        System.Threading.Tasks.Task SendPortalInvitationAsync(AppUser user, TenantInfo tenant, string token, CancellationToken cancellationToken);

        /// <summary>A password reset the user asked for: POST /api/auth/reset-password { userId, token, password }.</summary>
        System.Threading.Tasks.Task SendPasswordResetAsync(AppUser user, string token, CancellationToken cancellationToken);
    }

    /// <summary>
    /// Development: logs each e-mail's link (<see cref="AccountEmailLinks"/>, the client page that completes it) and
    /// the matching API request (user id and token), so it can be followed by hand. Elsewhere it logs that nothing
    /// was sent, without the token: a real sender (which puts the same links in the e-mails) must be registered
    /// before signup is opened.
    /// </summary>
    public sealed class LoggingAccountEmailSender : IAccountEmailSender
    {
        private readonly IHostEnvironment _environment;
        private readonly AccountEmailLinks _links;
        private readonly ILogger<LoggingAccountEmailSender> _logger;

        public LoggingAccountEmailSender(IHostEnvironment environment, AccountEmailLinks links, ILogger<LoggingAccountEmailSender> logger)
        {
            _environment = environment;
            _links = links;
            _logger = logger;
        }

        public System.Threading.Tasks.Task SendSignupConfirmationAsync(AppUser user, TenantInfo tenant, string token, CancellationToken cancellationToken)
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning("DEV signup confirmation for {Email} (workspace {Slug}): {Link} — or POST /api/auth/confirm-email {{\"userId\":\"{UserId}\",\"token\":\"{Token}\"}}",
                    user.Email, tenant.Slug, _links.ConfirmEmail(user.Id, token), user.Id, token);
            }
            else
            {
                _logger.LogError("Signup confirmation for user {UserId} was not sent: no account e-mail sender is configured", user.Id);
            }
            return System.Threading.Tasks.Task.CompletedTask;
        }

        public System.Threading.Tasks.Task SendSignupForExistingAccountAsync(AppUser existing, CancellationToken cancellationToken)
        {
            _logger.LogInformation("Signup attempted with the address of existing user {UserId}; no new workspace created", existing.Id);
            return System.Threading.Tasks.Task.CompletedTask;
        }

        public System.Threading.Tasks.Task SendPortalInvitationAsync(AppUser user, TenantInfo tenant, string token, CancellationToken cancellationToken)
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning("DEV portal invitation for {Email} (workspace {Slug}): {Link} — or POST /api/auth/accept-invite {{\"userId\":\"{UserId}\",\"token\":\"{Token}\",\"password\":\"...\"}}",
                    user.Email, tenant.Slug, _links.AcceptInvite(user.Id, token), user.Id, token);
            }
            else
            {
                _logger.LogError("Portal invitation for user {UserId} was not sent: no account e-mail sender is configured", user.Id);
            }
            return System.Threading.Tasks.Task.CompletedTask;
        }

        public System.Threading.Tasks.Task SendPasswordResetAsync(AppUser user, string token, CancellationToken cancellationToken)
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogWarning("DEV password reset for {Email}: {Link} — or POST /api/auth/reset-password {{\"userId\":\"{UserId}\",\"token\":\"{Token}\",\"password\":\"...\"}}",
                    user.Email, _links.ResetPassword(user.Id, token), user.Id, token);
            }
            else
            {
                _logger.LogError("Password reset for user {UserId} was not sent: no account e-mail sender is configured", user.Id);
            }
            return System.Threading.Tasks.Task.CompletedTask;
        }
    }

    /// <summary>A sign-up or confirmation result: the response body, or the problem to answer with.</summary>
    public sealed record SignupOutcome(int Status, object? Body, string? Title = null, string? Detail = null,
        IDictionary<string, string[]>? Errors = null);

    /// <summary>
    /// Self-signup: a new workspace (tenant, PendingVerification) and its owner (InternalStaff, CRM.Admin) in one
    /// transaction; the workspace's reference data is seeded right after; confirming the owner's e-mail activates it.
    /// </summary>
    public sealed class SignupService
    {
        public const string AdminRole = "CRM.Admin";

        /// <summary>Slugs that name parts of the product rather than a workspace.</summary>
        private static readonly HashSet<string> ReservedSlugs = new(StringComparer.Ordinal)
        {
            "admin", "api", "app", "auth", "help", "mail", "platform", "portal", "static", "status", "support", "system", "www",
        };

        private static readonly Regex SlugPattern = new("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", RegexOptions.Compiled);

        private readonly IServiceProvider _services;
        private readonly AuthDbContext _authDb;
        private readonly UserManager<AppUser> _users;
        private readonly RoleManager<IdentityRole> _roles;
        private readonly ITenantRegistry _registry;
        private readonly ITenantProvisioner _provisioner;
        private readonly ITenantScope _tenantScope;
        private readonly IAccountEmailSender _emails;
        private readonly SignupOptions _options;
        private readonly IHostEnvironment _environment;
        private readonly ILogger<SignupService> _logger;

        public SignupService(IServiceProvider services, AuthDbContext authDb, UserManager<AppUser> users, RoleManager<IdentityRole> roles,
            ITenantRegistry registry, ITenantProvisioner provisioner, ITenantScope tenantScope, IAccountEmailSender emails,
            IOptions<SignupOptions> options, IHostEnvironment environment, ILogger<SignupService> logger)
        {
            _environment = environment;
            _services = services;
            _authDb = authDb;
            _users = users;
            _roles = roles;
            _registry = registry;
            _provisioner = provisioner;
            _tenantScope = tenantScope;
            _emails = emails;
            _options = options.Value;
            _logger = logger;
        }

        public async System.Threading.Tasks.Task<SignupOutcome> SignupAsync(SignupRequest request, CancellationToken ct)
        {
            // ---- validation ----
            var errors = new Dictionary<string, string[]>();
            var company = request.CompanyName?.Trim() ?? string.Empty;
            var email = request.Email?.Trim() ?? string.Empty;
            if (company.Length is 0 or > 200) errors["companyName"] = new[] { "The company name is required (at most 200 characters)." };
            if (email.Length is 0 or > 256 || !new EmailAddressAttribute().IsValid(email)) errors["email"] = new[] { "A valid e-mail address is required." };
            if (request.DisplayName?.Trim().Length > 200) errors["displayName"] = new[] { "At most 200 characters." };

            string? requestedSlug = null;
            if (!string.IsNullOrWhiteSpace(request.Slug))
            {
                requestedSlug = request.Slug.Trim().ToLowerInvariant();
                if (!SlugPattern.IsMatch(requestedSlug) || requestedSlug.Contains("--") || ReservedSlugs.Contains(requestedSlug))
                {
                    errors["slug"] = new[] { "3-63 lower-case letters, digits and single dashes, not starting or ending with a dash, and not a reserved word." };
                }
            }

            if (string.IsNullOrEmpty(request.Password))
            {
                errors["password"] = new[] { "A password is required." };
            }
            else
            {
                var probe = new AppUser { UserName = email, Email = email };
                var passwordErrors = new List<string>();
                foreach (var validator in _users.PasswordValidators)
                {
                    var result = await validator.ValidateAsync(_users, probe, request.Password);
                    passwordErrors.AddRange(result.Errors.Select(e => e.Description));
                }
                if (passwordErrors.Count > 0) errors["password"] = passwordErrors.ToArray();
            }
            if (errors.Count > 0)
            {
                return new SignupOutcome(StatusCodes.Status400BadRequest, null, Errors: errors);
            }

            // ---- workspace address ----
            await using var appDb = ActivatorUtilities.CreateInstance<CRM.Data.ApplicationDbContext>(_services);
            var tenants = appDb.Set<TenantRecord>();
            string slug;
            if (requestedSlug is not null)
            {
                if (await tenants.AnyAsync(t => t.Slug == requestedSlug, ct)) return SlugTaken(requestedSlug);
                slug = requestedSlug;
            }
            else
            {
                slug = await FreeSlugAsync(tenants, company, ct);
            }

            // ---- an address that already has an account: same answer, nothing created (no account enumeration) ----
            if (await _users.FindByEmailAsync(email) is { } existing)
            {
                await _emails.SendSignupForExistingAccountAsync(existing, ct);
                return Accepted();
            }

            await EnsureRoleAsync(AdminRole);

            // ---- tenant + owner, one transaction (same database: the CRM context joins the auth context's) ----
            var tenantId = Guid.NewGuid();
            var user = new AppUser
            {
                UserName = email,
                Email = email,
                EmailConfirmed = false,
                DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? null : request.DisplayName.Trim(),
                TenantId = tenantId.ToString(),
                UserType = UserType.InternalStaff,
            };
            await using (var transaction = await _authDb.Database.BeginTransactionAsync(ct))
            {
                appDb.Database.SetDbConnection(_authDb.Database.GetDbConnection());
                await appDb.Database.UseTransactionAsync(transaction.GetDbTransaction(), ct);

                tenants.Add(new TenantRecord
                {
                    Id = tenantId,
                    Name = company,
                    Slug = slug,
                    Status = TenantStatus.PendingVerification,
                    Plan = _options.Plan,
                    CreatedAt = DateTime.UtcNow,
                });
                try
                {
                    await appDb.SaveChangesAsync(ct);
                }
                catch (DbUpdateException)
                {
                    await transaction.RollbackAsync(ct);
                    if (await SlugExistsAsync(slug, ct))
                    {
                        return SlugTaken(slug); // taken in the meantime (unique index)
                    }
                    throw;
                }

                var created = await _users.CreateAsync(user, request.Password!);
                if (created.Succeeded)
                {
                    created = await _users.AddToRoleAsync(user, AdminRole);
                }
                if (!created.Succeeded)
                {
                    await transaction.RollbackAsync(ct);
                    if (created.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName"))
                    {
                        return Accepted(); // signed up in the meantime: same answer as above
                    }
                    var key = created.Errors.All(e => e.Code.StartsWith("Password", StringComparison.Ordinal)) ? "password" : "account";
                    return new SignupOutcome(StatusCodes.Status400BadRequest, null,
                        Errors: new Dictionary<string, string[]> { [key] = created.Errors.Select(e => e.Description).ToArray() });
                }
                await transaction.CommitAsync(ct);
            }
            _logger.LogInformation("Signup: workspace {TenantId} ({Slug}) created for user {UserId}, waiting for confirmation", tenantId, slug, user.Id);

            var tenant = new TenantInfo(tenantId.ToString(), company, slug, TenantStatus.PendingVerification, _options.Plan);
            try
            {
                await _provisioner.SeedAsync(tenant.Id, ct); // this tenant only; activation repeats it if it fails here
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Signup: seeding workspace {TenantId} failed; it is retried on activation", tenantId);
            }

            var token = await _users.GenerateEmailConfirmationTokenAsync(user);
            await _emails.SendSignupConfirmationAsync(user, tenant, token, ct);
            // Development: the confirmation comes back too, so a local sign-up is confirmed from the page. Never
            // elsewhere (it would let anyone confirm an address they do not own), and never for an existing address.
            return Accepted(_environment.IsDevelopment() ? new DevConfirmation(user.Id, token) : null);
        }

        /// <summary>
        /// Confirms the owner's e-mail with the token from the confirmation e-mail; a waiting workspace is then seeded
        /// (again, idempotently), given the owner's CRM profile, and activated. Repeating it is harmless.
        /// </summary>
        public async System.Threading.Tasks.Task<SignupOutcome> ConfirmEmailAsync(ConfirmEmailRequest request, CancellationToken ct)
        {
            var user = string.IsNullOrWhiteSpace(request.UserId) ? null : await _users.FindByIdAsync(request.UserId.Trim());
            if (user is null || string.IsNullOrWhiteSpace(request.Token))
            {
                return InvalidConfirmation();
            }
            var valid = user.EmailConfirmed
                ? await _users.VerifyUserTokenAsync(user, _users.Options.Tokens.EmailConfirmationTokenProvider, UserManager<AppUser>.ConfirmEmailTokenPurpose, request.Token)
                : (await _users.ConfirmEmailAsync(user, request.Token)).Succeeded;
            if (!valid)
            {
                return InvalidConfirmation();
            }

            var tenant = await _registry.FindAsync(user.TenantId, ct);
            if (tenant is null)
            {
                return InvalidConfirmation();
            }
            if (tenant.Status == TenantStatus.PendingVerification && await _users.IsInRoleAsync(user, AdminRole))
            {
                await _provisioner.SeedAsync(tenant.Id, ct);
                await EnsureOwnerProfileAsync(tenant.Id, user.Id, ct);
                await using var scope = _services.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<TenantDirectory>().SetStatusAsync(tenant.Id, TenantStatus.Active, ct);
                tenant = tenant with { Status = TenantStatus.Active };
                _logger.LogInformation("Signup: workspace {TenantId} activated by user {UserId}", tenant.Id, user.Id);
            }
            if (tenant.Status == TenantStatus.Suspended)
            {
                return new SignupOutcome(StatusCodes.Status403Forbidden, null, "TenantInactive", "The workspace is suspended.");
            }
            return new SignupOutcome(StatusCodes.Status200OK, new { tenantId = tenant.Id, slug = tenant.Slug, status = tenant.Status.ToString() });
        }

        /// <summary>The owner's CRM profile (CRM.UserManagement), so the CRM knows them as one of its users.</summary>
        private async System.Threading.Tasks.Task EnsureOwnerProfileAsync(string tenantId, string userId, CancellationToken ct)
        {
            using (_tenantScope.Begin(tenantId))
            await using (var scope = _services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>();
                var profiles = db.Set<CRM.UserManagement.Models.UserManagement>();
                if (!await profiles.AnyAsync(u => u.UserId == userId, ct))
                {
                    profiles.Add(new CRM.UserManagement.Models.UserManagement
                    {
                        Id = CRM.Shared.SeedIds.For(tenantId, "UserManagement", userId),
                        UserId = userId,
                        CreatedBy = userId,
                    });
                    await db.SaveChangesAsync(ct);
                }
            }
        }

        private async System.Threading.Tasks.Task EnsureRoleAsync(string role)
        {
            if (await _roles.RoleExistsAsync(role)) return;
            var created = await _roles.CreateAsync(new IdentityRole(role));
            if (!created.Succeeded && !await _roles.RoleExistsAsync(role)) // another signup may have just created it
            {
                throw new InvalidOperationException($"Role {role} could not be created: {string.Join("; ", created.Errors.Select(e => e.Description))}");
            }
        }

        /// <summary>The company name as a slug, made unique with -2, -3, ... (or a random one when the name gives none).</summary>
        private static async System.Threading.Tasks.Task<string> FreeSlugAsync(DbSet<TenantRecord> tenants, string company, CancellationToken ct)
        {
            var baseSlug = TenantDirectory.ToSlug(company);
            if (baseSlug.Length > 50) baseSlug = baseSlug[..50].TrimEnd('-');
            if (!SlugPattern.IsMatch(baseSlug) || ReservedSlugs.Contains(baseSlug))
            {
                baseSlug = $"workspace-{Guid.NewGuid():N}"[..20];
            }
            var taken = await tenants.Where(t => t.Slug == baseSlug || t.Slug.StartsWith(baseSlug + "-"))
                .Select(t => t.Slug).ToListAsync(ct);
            if (!taken.Contains(baseSlug)) return baseSlug;
            for (var n = 2; ; n++)
            {
                var candidate = $"{baseSlug}-{n}";
                if (!taken.Contains(candidate)) return candidate;
            }
        }

        private async System.Threading.Tasks.Task<bool> SlugExistsAsync(string slug, CancellationToken ct)
        {
            await using var scope = _services.CreateAsyncScope();
            return await scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>()
                .Set<TenantRecord>().AnyAsync(t => t.Slug == slug, ct);
        }

        private static SignupOutcome Accepted(DevConfirmation? devConfirmation = null) => new(StatusCodes.Status202Accepted,
            new SignupAccepted(nameof(TenantStatus.PendingVerification),
                "Check your e-mail to confirm your address and activate the workspace.", devConfirmation));

        private static SignupOutcome SlugTaken(string slug) =>
            new(StatusCodes.Status409Conflict, null, "SlugTaken", $"The workspace address '{slug}' is taken.");

        private static SignupOutcome InvalidConfirmation() =>
            new(StatusCodes.Status400BadRequest, null, "InvalidConfirmation", "The confirmation link is invalid or has expired.");
    }

    public static class SignupEndpoints
    {
        public const string RateLimitPolicy = "signup";

        /// <summary>Sign-up settings, its service, the account e-mail sender and the per-IP sign-up limit.</summary>
        public static IServiceCollection AddCrmSignup(this IServiceCollection services, IConfiguration configuration)
        {
            services.AddOptions<SignupOptions>()
                .Bind(configuration.GetSection(SignupOptions.SectionName))
                .Validate(o => o.PerHourPerIp > 0 && !string.IsNullOrWhiteSpace(o.Plan), $"{SignupOptions.SectionName}: PerHourPerIp must be positive and Plan set.")
                .ValidateOnStart();
            services.AddScoped<SignupService>();
            AccountEmailLinks.Register(services, configuration);
            services.AddSingleton<IAccountEmailSender, LoggingAccountEmailSender>();
            services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromHours(24));
            services.Configure<RateLimiterOptions>(options => options.AddPolicy(RateLimitPolicy, http =>
                RateLimitPartition.GetFixedWindowLimiter(
                    http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = http.RequestServices.GetRequiredService<IOptions<SignupOptions>>().Value.PerHourPerIp,
                        Window = TimeSpan.FromHours(1),
                        QueueLimit = 0,
                    })));
            return services;
        }

        /// <summary>
        /// <c>POST /api/auth/signup</c> <c>{ companyName, slug?, email, password, displayName? }</c> → 202 (also for an
        /// address that already has an account); <c>POST /api/auth/confirm-email</c> <c>{ userId, token }</c> → 200 with
        /// the activated workspace. Anonymous and rate limited.
        /// </summary>
        public static void MapCrmSignupEndpoints(this WebApplication app)
        {
            app.MapPost("/api/auth/signup", async (SignupRequest? body, SignupService signup, IOptions<SignupOptions> options, HttpContext http, CancellationToken ct) =>
                {
                    if (!options.Value.Enabled) return Results.NotFound();
                    return ToResult(await signup.SignupAsync(body ?? new SignupRequest(null, null, null, null, null), ct), http);
                })
                .AllowAnonymous()
                .RequireRateLimiting(RateLimitPolicy)
                .WithTags("Auth")
                .WithName("Signup")
                .WithDescription("Creates a workspace and its owner, waiting for e-mail confirmation.");

            app.MapPost("/api/auth/confirm-email", async (ConfirmEmailRequest? body, SignupService signup, HttpContext http, CancellationToken ct) =>
                    ToResult(await signup.ConfirmEmailAsync(body ?? new ConfirmEmailRequest(null, null), ct), http))
                .AllowAnonymous()
                .RequireRateLimiting(SignInEndpoints.RateLimitPolicy)
                .WithTags("Auth")
                .WithName("ConfirmEmail")
                .WithDescription("Confirms the owner's e-mail address and activates the workspace.");
        }

        private static IResult ToResult(SignupOutcome outcome, HttpContext http)
        {
            http.Response.Headers.CacheControl = "no-store";
            if (outcome.Errors is not null) return Results.ValidationProblem(outcome.Errors);
            if (outcome.Title is not null) return Results.Problem(statusCode: outcome.Status, title: outcome.Title, detail: outcome.Detail);
            return Results.Json(outcome.Body, statusCode: outcome.Status);
        }
    }
}
