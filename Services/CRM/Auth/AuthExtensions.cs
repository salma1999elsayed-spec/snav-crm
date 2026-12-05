using BuildingBlocks.EFCore;
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace CRM.Auth
{
    /// <summary>Authorization policy names.</summary>
    public static class AuthPolicies
    {
        /// <summary>A signed-in InternalStaff user (token "utype"). The default for every endpoint.</summary>
        public const string Staff = "Staff";

        /// <summary>A signed-in InternalStaff user with role CRM.Admin (workspace administration, e.g. API keys).</summary>
        public const string Admin = "Admin";

        /// <summary>A signed-in PortalCustomer (a customer's contact): only the api/{tenant}/portal/... endpoints.</summary>
        public const string Portal = "Portal";

        /// <summary>Any signed-in user with an access token (staff or portal); not an API key. Only GET /api/auth/me.</summary>
        public const string SignedIn = "SignedIn";
    }

    public static class AuthExtensions
    {
        private const string RecordVisibilityAdminRole = CRM.Shared.RecordVisibility.AdminRole;

        /// <summary>
        /// Every endpoint requires <see cref="AuthPolicies.Staff"/> unless it is marked otherwise ([AllowAnonymous] /
        /// .AllowAnonymous(), or its own policy later for portal and integration endpoints). No token, or an invalid
        /// one, is answered with 401 (gRPC Unauthenticated); a valid token of another user type, or a valid API key,
        /// with 403 (gRPC PermissionDenied).
        /// </summary>
        public static IServiceCollection AddCrmAuthorization(this IServiceCollection services)
        {
            // The API key scheme is evaluated too, so a valid key on a staff endpoint is a 403, not a 401.
            var staff = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme, CRM.Auth.ApiKeys.ApiKeyAuthenticationHandler.SchemeName)
                .RequireAuthenticatedUser()
                .RequireClaim(AppClaims.UserType, nameof(UserType.InternalStaff))
                .Build();
            var admin = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
                .RequireAuthenticatedUser()
                .RequireClaim(AppClaims.UserType, nameof(UserType.InternalStaff))
                .RequireRole(RecordVisibilityAdminRole)
                .Build();
            // Portal tokens satisfy only this policy (and staff tokens never do): no token → 401, another user type → 403.
            var portal = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
                .RequireAuthenticatedUser()
                .RequireClaim(AppClaims.UserType, nameof(UserType.PortalCustomer))
                .Build();
            var signedIn = new AuthorizationPolicyBuilder(JwtBearerDefaults.AuthenticationScheme)
                .RequireAuthenticatedUser()
                .RequireClaim(AppClaims.UserType)
                .Build();
            services.AddAuthorization(options =>
            {
                options.AddPolicy(AuthPolicies.SignedIn, signedIn);
                options.AddPolicy(AuthPolicies.Staff, staff);
                options.AddPolicy(AuthPolicies.Admin, admin);
                options.AddPolicy(AuthPolicies.Portal, portal);
                options.FallbackPolicy = staff;
            });
            return services;
        }

        /// <summary>
        /// ASP.NET Core Identity on <see cref="AuthDbContext"/> (same database as the CRM, "auth" schema). Identity core
        /// only: no cookie scheme, so JWT bearer stays the default authentication scheme.
        /// </summary>
        public static IServiceCollection AddCrmIdentity(this IServiceCollection services)
        {
            services.AddDbContext<AuthDbContext>((sp, options) =>
                options.UseSqlServer(sp.GetRequiredService<ServiceDbOptions<CRM.Data.ApplicationDbContext>>().ConnectionString));

            services.AddIdentityCore<AppUser>(options =>
                {
                    options.User.RequireUniqueEmail = true;
                    options.Password.RequiredLength = 12;
                    options.Lockout.MaxFailedAccessAttempts = 5;
                    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
                })
                .AddRoles<IdentityRole>()
                .AddEntityFrameworkStores<AuthDbContext>()
                // E-mail confirmation tokens (sign-up), data-protection based.
                .AddDefaultTokenProviders();
            return services;
        }

        /// <summary>Applies the auth schema's pending migrations (every environment, like the CRM's own migrations).</summary>
        public static async System.Threading.Tasks.Task MigrateAuthDatabaseAsync(this WebApplication app, CancellationToken cancellationToken = default)
        {
            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AuthDbContext>();
            var pending = (await db.Database.GetPendingMigrationsAsync(cancellationToken)).ToList();
            if (pending.Count > 0)
            {
                app.Logger.LogInformation("Applying {Count} migration(s) to {Context}: {Migrations}", pending.Count, nameof(AuthDbContext), pending);
                await db.Database.MigrateAsync(cancellationToken);
            }
        }
    }
}
