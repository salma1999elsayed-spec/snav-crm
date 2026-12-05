using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

// Every test class shares one test database; running them in parallel would start several hosts that migrate and
// seed it at the same time.
[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace MyCrm.IntegrationTests;

/// <summary>
/// The CRM API in-process (TestServer), in Development, against its own LocalDB database (MyCrmTest; created,
/// migrated and seeded by the app's own startup, so the dev users and dev tenant exist). MyCrmDev is not touched.
/// </summary>
/// <remarks>
/// Settings are passed as environment variables because the app reads some of them while it is being built
/// (environment-dependent registrations); they are set while the host is created and restored afterwards.
/// </remarks>
public class CrmApiFactory : WebApplicationFactory<Program>
{
    public const string DevTenant = "4b129e86-895f-4a62-ab0f-ce14bcdc6cbc";
    /// <summary>Not a tenant of the tenant table: requests for it are unknown (400).</summary>
    public const string OtherTenant = "efc985df-3f2e-43c1-b315-2c35d9b99a3d";
    /// <summary>The second dev tenant (appsettings.Development.json): seeded, active, with no dev users or dev data.</summary>
    public const string SecondDevTenant = "8a3f6c2e-5d14-4b7a-9e01-2c6b8d4f7a93";
    public const string ManagerId = "0d5e7a01-0000-4000-8000-000000000001";
    public const string RepId = "0d5e7a01-0000-4000-8000-000000000002";

    public const string TestConnectionString =
        "Server=(localdb)\\mssqllocaldb;Database=MyCrmTest;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True";

    private static readonly object HostLock = new();

    /// <summary>DevAuth:AutoSignInUser for this host; empty = auto sign-in off.</summary>
    protected virtual string AutoSignInUser => string.Empty;

    /// <summary>More settings for this host (environment variable names, e.g. "Authentication__AuthRequestsPerMinute").</summary>
    protected virtual IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>();

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var settings = new Dictionary<string, string>
        {
            ["ASPNETCORE_ENVIRONMENT"] = "Development",
            ["ServiceDbOptions__ConnectionString"] = TestConnectionString,
            ["DevAuth__AutoSignInUser"] = AutoSignInUser,
        };
        foreach (var (key, value) in ExtraSettings)
        {
            settings[key] = value;
        }
        // Never the developer's user-secrets (real Meta app secrets, the tunnel address...): each test host gets only
        // the settings above, so a test of "not configured" stays true on a machine set up for real channels.
        builder.ConfigureAppConfiguration((_, config) =>
        {
            foreach (var source in config.Sources.OfType<Microsoft.Extensions.Configuration.Json.JsonConfigurationSource>()
                         .Where(s => string.Equals(s.Path, "secrets.json", StringComparison.OrdinalIgnoreCase)).ToList())
            {
                config.Sources.Remove(source);
            }
        });
        lock (HostLock)
        {
            var previous = settings.Keys.ToDictionary(k => k, Environment.GetEnvironmentVariable);
            try
            {
                foreach (var (key, value) in settings)
                {
                    Environment.SetEnvironmentVariable(key, value);
                }
                return base.CreateHost(builder);
            }
            finally
            {
                foreach (var (key, value) in previous)
                {
                    Environment.SetEnvironmentVariable(key, value);
                }
            }
        }
    }

    /// <summary>A token signed with the app's own key, as the real issuer would make it.</summary>
    public string Token(string tenantId = DevTenant, string userType = "InternalStaff", string userId = ManagerId,
        params string[] roles) =>
        Services.GetRequiredService<IJwtTokenIssuer>()
            .Issue(new TokenSubject(userId, tenantId, userType, "manager@example.com", "Dev Sales Manager", roles))
            .AccessToken;

    /// <summary>Runs <paramref name="work"/> on the app's CRM DbContext for the dev tenant (tenant filter on).</summary>
    public Task<T> WithDb<T>(Func<CRM.Data.ApplicationDbContext, Task<T>> work) => WithDb(DevTenant, work);

    /// <summary>Runs <paramref name="work"/> on the app's CRM DbContext for <paramref name="tenantId"/> (tenant filter on).</summary>
    public async Task<T> WithDb<T>(string tenantId, Func<CRM.Data.ApplicationDbContext, Task<T>> work)
    {
        using var scope = Services.CreateScope();
        using (scope.ServiceProvider.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(tenantId))
        {
            return await work(scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>());
        }
    }

    /// <summary>Runs <paramref name="work"/> with the services of a new scope (UserManager, AuthDbContext, ...).</summary>
    public async Task<T> WithServices<T>(Func<IServiceProvider, Task<T>> work)
    {
        using var scope = Services.CreateScope();
        return await work(scope.ServiceProvider);
    }

    /// <summary>
    /// A token signed with the app's key but built by hand, for cases the issuer refuses to make (no tenant, already
    /// expired). <paramref name="claims"/> replaces the default claims.
    /// </summary>
    public string HandMadeToken(Dictionary<string, object> claims, DateTime? expires = null)
    {
        var key = Services.GetRequiredService<JwtSigningKey>();
        var issuedAt = (expires ?? DateTime.UtcNow.AddMinutes(10)).AddMinutes(-15);
        return new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = "mycrm",
            Audience = "mycrm-api",
            IssuedAt = issuedAt,
            NotBefore = issuedAt,
            Expires = expires ?? DateTime.UtcNow.AddMinutes(10),
            Claims = claims,
            SigningCredentials = key.SigningCredentials,
        });
    }
}

/// <summary>The same API with dev auto sign-in on, as the manager.</summary>
public sealed class CrmApiAutoSignInFactory : CrmApiFactory
{
    protected override string AutoSignInUser => "manager";
}

/// <summary>The same API with dev auto sign-in on, as the dev workspace admin.</summary>
public sealed class CrmApiAdminAutoSignInFactory : CrmApiFactory
{
    protected override string AutoSignInUser => "admin";
}
