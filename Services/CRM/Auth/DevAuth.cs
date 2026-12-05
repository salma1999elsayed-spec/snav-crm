using BuildingBlocks.Web;
using CRM.Auth;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

// Next to DevDataSeeder (namespace DevSeed), outside the CRM namespace for the same reason.
namespace DevSeed;

/// <summary>
/// Development-only sign-in helpers: the dev users, and <c>POST /api/dev/token</c>, which issues an access token for one
/// of them without a password (for Postman, scripts and Swagger). Both refuse to run outside Development.
/// </summary>
public static class DevAuth
{
    /// <summary>A dev user: the key used by the token endpoint ("manager", "rep", "admin", "portal"), and its roles.</summary>
    public sealed record DevUser(string Key, string Id, string Email, string DisplayName, UserType UserType, params string[] Roles);

    /// <summary>The dev portal customer's id.</summary>
    public const string PortalUserId = "0d5e7a01-0000-4000-8000-000000000003";

    /// <summary>The dev workspace admin's id.</summary>
    public const string AdminUserId = "0d5e7a01-0000-4000-8000-000000000004";

    /// <summary>
    /// The dev data seed's two staff users (same ids, so their tokens' "sub" matches CRM.UserManagement.UserId and the
    /// records they own), a workspace admin (CRM.Admin, as a self-signup owner is; given a CRM profile on start), and a
    /// portal customer linked to a dev contact that has an account. Fake addresses on example.com.
    /// </summary>
    public static readonly IReadOnlyList<DevUser> Users = new[]
    {
        new DevUser("manager", DevDataSeeder.SalesManagerUserId, "manager@example.com", "Dev Sales Manager", UserType.InternalStaff),
        new DevUser("rep", DevDataSeeder.SalesRepUserId, "rep@example.com", "Dev Sales Rep", UserType.InternalStaff),
        new DevUser("admin", AdminUserId, "admin@example.com", "Dev Workspace Admin", UserType.InternalStaff, SignupService.AdminRole),
        new DevUser("portal", PortalUserId, "portal@example.com", "Dev Portal Customer", UserType.PortalCustomer),
    };

    /// <summary>
    /// The "DevAuth" section. <see cref="AutoSignInUser"/>: a dev user key ("manager", "rep", "admin") or e-mail; empty (the
    /// default) turns auto sign-in off. Setting it outside Development stops the app at startup.
    /// </summary>
    public sealed class DevAuthOptions
    {
        public const string SectionName = "DevAuth";
        public string? AutoSignInUser { get; set; }

        /// <summary>
        /// Password of the dev users for <c>POST /api/auth/login</c> (at least 12 characters). Empty (the default) leaves
        /// them without one, so only the dev token endpoint signs them in. Set it in user-secrets or the environment,
        /// never in a committed file.
        /// </summary>
        public string? UserPassword { get; set; }
    }

    /// <summary>Response header naming the dev user a request was auto-signed-in as.</summary>
    public const string AutoSignInHeader = "X-Dev-Auto-SignIn";

    /// <summary>Request header that skips auto sign-in for one request (to test anonymous behaviour while it is on).</summary>
    public const string AnonymousHeader = "X-Dev-Anonymous";

    public sealed record DevTokenRequest(string? User);

    public sealed record DevTokenResponse(string AccessToken, string TokenType, DateTime ExpiresAtUtc, string UserId,
        string Email, string TenantId, string UserType);

    /// <summary>
    /// Creates the dev users in the first DevSeed tenant and, when <see cref="DevAuthOptions.UserPassword"/> is set, gives
    /// them that password (kept in sync on each start). Each also gets its roles, and a staff user with roles (the admin)
    /// a CRM profile. Idempotent: otherwise an existing user is left as it is.
    /// </summary>
    public static async System.Threading.Tasks.Task SeedDevUsersAsync(this WebApplication app, CancellationToken cancellationToken = default)
    {
        EnsureDevelopment(app.Environment);
        var tenantId = app.Services.GetRequiredService<IOptions<DevSeedOptions>>().Value.TenantIds.FirstOrDefault()?.Trim();
        if (string.IsNullOrWhiteSpace(tenantId))
        {
            app.Logger.LogWarning("Dev users: DevSeed:TenantIds is empty; no dev users created");
            return;
        }

        var password = app.Configuration.GetSection(DevAuthOptions.SectionName).Get<DevAuthOptions>()?.UserPassword;
        await using var scope = app.Services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        foreach (var dev in Users)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var contactId = dev.UserType == UserType.PortalCustomer ? await DevPortalContactAsync(app, tenantId, cancellationToken) : null;
            if (await users.FindByIdAsync(dev.Id) is { } existing)
            {
                if (contactId is not null && existing.ContactId != contactId)
                {
                    existing.ContactId = contactId;
                    await users.UpdateAsync(existing);
                }
                await EnsurePasswordAsync(users, existing, password);
                await EnsureRolesAsync(app, scope.ServiceProvider, users, existing, dev, tenantId, cancellationToken);
                continue;
            }

            var result = await users.CreateAsync(new AppUser
            {
                Id = dev.Id,
                UserName = dev.Email,
                Email = dev.Email,
                EmailConfirmed = true,
                DisplayName = dev.DisplayName,
                TenantId = tenantId,
                UserType = dev.UserType,
                ContactId = contactId,
            });
            if (!result.Succeeded && await users.FindByIdAsync(dev.Id) is null) // else another host starting at once created it
            {
                throw new InvalidOperationException(
                    $"Dev user {dev.Email} could not be created: {string.Join("; ", result.Errors.Select(e => e.Description))}");
            }
            app.Logger.LogInformation("Dev users: created {Email} ({UserType}) in tenant {TenantId}", dev.Email, dev.UserType, tenantId);
            var createdUser = (await users.FindByIdAsync(dev.Id))!;
            await EnsurePasswordAsync(users, createdUser, password);
            await EnsureRolesAsync(app, scope.ServiceProvider, users, createdUser, dev, tenantId, cancellationToken);
        }
    }

    /// <summary>
    /// The dev user's roles (each created when missing) and, for a staff user with roles (the admin, whom the dev data
    /// seed does not know), a CRM profile in the dev tenant, as a confirmed self-signup owner gets.
    /// </summary>
    private static async System.Threading.Tasks.Task EnsureRolesAsync(WebApplication app, IServiceProvider services,
        UserManager<AppUser> users, AppUser user, DevUser dev, string tenantId, CancellationToken ct)
    {
        if (dev.Roles.Length == 0)
        {
            return;
        }
        var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
        foreach (var role in dev.Roles)
        {
            if (!await roles.RoleExistsAsync(role))
            {
                var created = await roles.CreateAsync(new IdentityRole(role));
                if (!created.Succeeded && !await roles.RoleExistsAsync(role))
                {
                    throw new InvalidOperationException($"Dev users: role {role} could not be created: {string.Join("; ", created.Errors.Select(e => e.Description))}");
                }
            }
            if (!await users.IsInRoleAsync(user, role))
            {
                var added = await users.AddToRoleAsync(user, role);
                if (!added.Succeeded && !await users.IsInRoleAsync(user, role)) // another host starting at once may have added it
                {
                    throw new InvalidOperationException($"Dev user {dev.Email}: role {role} could not be added: {string.Join("; ", added.Errors.Select(e => e.Description))}");
                }
            }
        }

        if (dev.UserType != UserType.InternalStaff)
        {
            return;
        }
        using (app.Services.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(tenantId))
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>();
            var profiles = db.Set<CRM.UserManagement.Models.UserManagement>();
            if (!await profiles.AnyAsync(u => u.UserId == dev.Id, ct))
            {
                profiles.Add(new CRM.UserManagement.Models.UserManagement
                {
                    Id = CRM.Shared.SeedIds.For(tenantId, "UserManagement", dev.Id),
                    UserId = dev.Id,
                    CreatedBy = dev.Id,
                });
                try
                {
                    await db.SaveChangesAsync(ct);
                }
                catch (DbUpdateException)
                {
                    // Fine when another host starting at once added it (same deterministic id).
                    if (!await ProfileExistsAsync(app, tenantId, dev.Id, ct)) throw;
                }
            }
        }
    }

    private static async System.Threading.Tasks.Task<bool> ProfileExistsAsync(WebApplication app, string tenantId, string userId, CancellationToken ct)
    {
        using (app.Services.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(tenantId))
        await using (var scope = app.Services.CreateAsyncScope())
        {
            return await scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>()
                .Set<CRM.UserManagement.Models.UserManagement>().AnyAsync(u => u.UserId == userId, ct);
        }
    }

    /// <summary>
    /// The dev portal customer's contact: the dev tenant's first contact (by code) whose account has an owner, so cases
    /// opened in the portal reach that owner's team (CRMSeeder's sample account has none).
    /// </summary>
    private static async System.Threading.Tasks.Task<Guid?> DevPortalContactAsync(WebApplication app, string tenantId, CancellationToken ct)
    {
        using (app.Services.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(tenantId))
        await using (var scope = app.Services.CreateAsyncScope())
        {
            return await scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<CRM.Models.Contact>()
                .Where(c => c.AccountId != null && c.Account != null && c.Account.OwnerId != null).OrderBy(c => c.Code).Select(c => (Guid?)c.Id)
                .FirstOrDefaultAsync(ct);
        }
    }

    /// <summary>Sets the configured dev password when one is set and differs; an empty setting changes nothing.</summary>
    private static async System.Threading.Tasks.Task EnsurePasswordAsync(UserManager<AppUser> users, AppUser user, string? password)
    {
        if (string.IsNullOrEmpty(password) || await users.CheckPasswordAsync(user, password))
        {
            return;
        }
        if (await users.HasPasswordAsync(user))
        {
            Check(await users.RemovePasswordAsync(user), user);
        }
        Check(await users.AddPasswordAsync(user, password), user);

        static void Check(IdentityResult result, AppUser user)
        {
            if (!result.Succeeded)
            {
                throw new InvalidOperationException(
                    $"Dev user {user.Email}: {DevAuthOptions.SectionName}:UserPassword was refused: {string.Join("; ", result.Errors.Select(e => e.Description))}");
            }
        }
    }

    /// <summary>
    /// <c>POST /api/dev/token</c> with <c>{ "user": "manager" | "rep" | "admin" | "portal" | an e-mail }</c> (default "manager"): a signed
    /// access token for that dev user, exactly as a real sign-in will issue it.
    /// </summary>
    public static void MapDevTokenEndpoint(this WebApplication app)
    {
        EnsureDevelopment(app.Environment);
        app.MapPost("/api/dev/token", async (DevTokenRequest? request, UserManager<AppUser> users, IJwtTokenIssuer issuer) =>
            {
                var key = string.IsNullOrWhiteSpace(request?.User) ? "manager" : request!.User!.Trim();
                var dev = Find(key);
                var user = dev is null ? null : await users.FindByIdAsync(dev.Id);
                if (user is null)
                {
                    return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "DevUserNotFound",
                        detail: $"No dev user '{key}'. Known: {string.Join(", ", Users.Select(u => u.Key))}.");
                }

                var token = await IssueAsync(users, issuer, user);
                return Results.Json(new DevTokenResponse(token.AccessToken, "Bearer", token.ExpiresAtUtc, user.Id,
                    user.Email ?? string.Empty, user.TenantId, user.UserType.ToString()));
            })
            .AllowAnonymous()
            .WithTags("Dev")
            .WithName("DevToken")
            .WithDescription("Development only: an access token for a dev user (manager, rep, admin, portal), without a password.");
    }

    /// <summary>
    /// Optional dev auto sign-in (<c>DevAuth:AutoSignInUser</c>). Call it in every environment, before
    /// <c>UseAuthentication()</c>: it does nothing when the setting is empty, and stops the app when it is set outside
    /// Development or names an unknown dev user. When on, a request without an <c>Authorization</c> header (and
    /// without <c>X-Dev-Anonymous: true</c>) gets <c>Authorization: Bearer</c> with a real token of that dev user, so
    /// it goes through the normal token validation and tenant check. Requests that carry a token, valid or not, are
    /// left as they are. So are requests with an X-Api-Key (an API key caller, not the dev user), and webhook
    /// deliveries (<c>/api/webhooks/…</c>): they come from outside services, are anonymous in every environment and
    /// signed instead, so their processing must not run as the dev user. A <c>/hubs/crm</c> request with an
    /// <c>access_token</c> query value carries a token too (WebSockets cannot send headers), so it is left alone.
    /// </summary>
    public static void UseDevAutoSignIn(this WebApplication app)
    {
        var key = app.Configuration.GetSection(DevAuthOptions.SectionName).Get<DevAuthOptions>()?.AutoSignInUser?.Trim();
        if (string.IsNullOrEmpty(key))
        {
            return;
        }
        if (!app.Environment.IsDevelopment())
        {
            throw new InvalidOperationException(
                $"{DevAuthOptions.SectionName}:AutoSignInUser is set in the '{app.Environment.EnvironmentName}' environment; dev auto sign-in is Development-only.");
        }
        var dev = Find(key) ?? throw new InvalidOperationException(
            $"{DevAuthOptions.SectionName}:AutoSignInUser '{key}' is not a dev user. Known: {string.Join(", ", Users.Select(u => u.Key))}.");

        app.Logger.LogWarning("Dev auto sign-in is ON: requests without a token run as {Email}", dev.Email);
        var cache = new AutoSignInToken();
        app.Use(async (context, next) =>
        {
            var request = context.Request;
            var optOut = string.Equals(request.Headers[AnonymousHeader].ToString(), "true", StringComparison.OrdinalIgnoreCase)
                         || request.Path.StartsWithSegments("/api/webhooks", StringComparison.OrdinalIgnoreCase)
                         // A hub connection that brings its own token (access_token: WebSockets cannot send headers).
                         || (request.Path.StartsWithSegments(CRM.Realtime.CrmHub.Path, StringComparison.OrdinalIgnoreCase)
                             && !string.IsNullOrEmpty(request.Query[CRM.Realtime.CrmRealtimeExtensions.AccessTokenQuery].ToString()));
            if (!optOut && string.IsNullOrEmpty(request.Headers.Authorization.ToString()) && !request.Headers.ContainsKey("X-Api-Key"))
            {
                var token = await cache.GetAsync(context.RequestServices, dev);
                if (token is not null)
                {
                    request.Headers.Authorization = $"Bearer {token}";
                    context.Response.Headers[AutoSignInHeader] = dev.Key;
                }
            }
            await next(context);
        });
    }

    /// <summary>The auto sign-in user's token, reused until a minute before it expires.</summary>
    private sealed class AutoSignInToken
    {
        private readonly SemaphoreSlim _lock = new(1, 1);
        private IssuedToken? _token;

        public async System.Threading.Tasks.Task<string?> GetAsync(IServiceProvider services, DevUser dev)
        {
            if (_token is { } current && current.ExpiresAtUtc > DateTime.UtcNow.AddMinutes(1))
            {
                return current.AccessToken;
            }

            await _lock.WaitAsync();
            try
            {
                if (_token is { } fresh && fresh.ExpiresAtUtc > DateTime.UtcNow.AddMinutes(1))
                {
                    return fresh.AccessToken;
                }
                var users = services.GetRequiredService<UserManager<AppUser>>();
                var user = await users.FindByIdAsync(dev.Id);
                if (user is null)
                {
                    services.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(DevAuth))
                        .LogWarning("Dev auto sign-in: dev user {Email} does not exist yet; the request stays anonymous", dev.Email);
                    return null;
                }
                _token = await IssueAsync(users, services.GetRequiredService<IJwtTokenIssuer>(), user);
                return _token.AccessToken;
            }
            finally
            {
                _lock.Release();
            }
        }
    }

    private static DevUser? Find(string key) =>
        Users.FirstOrDefault(u => string.Equals(u.Key, key, StringComparison.OrdinalIgnoreCase)
                                  || string.Equals(u.Email, key, StringComparison.OrdinalIgnoreCase));

    private static async System.Threading.Tasks.Task<IssuedToken> IssueAsync(UserManager<AppUser> users, IJwtTokenIssuer issuer, AppUser user)
    {
        var roles = await users.GetRolesAsync(user);
        return issuer.Issue(new TokenSubject(user.Id, user.TenantId, user.UserType.ToString(), user.Email,
            user.DisplayName, roles.ToList()));
    }

    private static void EnsureDevelopment(IHostEnvironment environment)
    {
        if (!environment.IsDevelopment())
        {
            throw new InvalidOperationException("Dev sign-in helpers are Development-only.");
        }
    }
}
