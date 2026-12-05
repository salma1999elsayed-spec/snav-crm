using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Health;
using CRM.Tenants;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace MyCrm.IntegrationTests;

/// <summary>The API in another environment (Production by default), with a real RSA signing key as production requires.</summary>
public class EnvironmentApiFactory : CrmApiFactory
{
    /// <summary>On one line (spaces for line breaks), as an env file holds it (DEPLOYMENT.md): the PEM reader accepts that.</summary>
    private static readonly string SigningKeyPem = RSA.Create(2048).ExportRSAPrivateKeyPem().ReplaceLineEndings(" ");

    private readonly string _environment;
    private readonly string _autoSignInUser;

    public EnvironmentApiFactory() : this("Production", string.Empty) { }

    protected EnvironmentApiFactory(string environment, string autoSignInUser)
    {
        _environment = environment;
        _autoSignInUser = autoSignInUser;
    }

    public static EnvironmentApiFactory For(string environment, string autoSignInUser) => new(environment, autoSignInUser);

    protected override string AutoSignInUser => _autoSignInUser;

    protected override IReadOnlyDictionary<string, string> ExtraSettings => new Dictionary<string, string>
    {
        ["ASPNETCORE_ENVIRONMENT"] = _environment,
        ["Authentication__SigningKey"] = SigningKeyPem,
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseEnvironment(_environment);
    }
}

/// <summary>Dev auto sign-in can never run outside Development: the app refuses to start.</summary>
public sealed class DevAutoSignInGuardTests
{
    [Theory]
    [InlineData("Production")]
    [InlineData("Staging")]
    public void Startup_fails_when_DevAuth_AutoSignInUser_is_set_outside_Development(string environment)
    {
        using var factory = EnvironmentApiFactory.For(environment, "manager");
        var error = Assert.ThrowsAny<Exception>(() => factory.Services);
        var messages = Chain(error).Select(e => e.Message).ToList();
        Assert.Contains(messages, m => m.Contains("DevAuth:AutoSignInUser is set in the '" + environment + "' environment")
                                       && m.Contains("Development-only"));
    }

    private static IEnumerable<Exception> Chain(Exception error)
    {
        for (Exception? e = error; e is not null; e = e.InnerException)
        {
            yield return e;
            if (e is AggregateException aggregate)
            {
                foreach (var inner in aggregate.InnerExceptions.SelectMany(Chain)) yield return inner;
            }
        }
    }
}

/// <summary>
/// Step P1 in Production: health endpoints (anonymous, structured, no secrets), the security headers on every kind of
/// response, and nothing of Development (no dev token endpoint, no auto sign-in).
/// </summary>
public sealed class ProductionReadinessTests : IClassFixture<EnvironmentApiFactory>
{
    private readonly EnvironmentApiFactory _api;
    private readonly HttpClient _client;

    public ProductionReadinessTests(EnvironmentApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task A_signup_answer_never_carries_the_confirmation_outside_Development()
    {
        var id = Guid.NewGuid().ToString("N")[..12];
        var email = $"signup-{id}@example.com";
        try
        {
            using var response = await _client.PostAsJsonAsync("/api/auth/signup",
                new { companyName = $"Test t-{id}", slug = $"t-{id}", email, password = "Signup-test-Passw0rd!" });
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            var body = await Json(response);
            Assert.False(body.TryGetProperty("devConfirmation", out _));
            Assert.Equal(new[] { "message", "status" }, body.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
        }
        finally
        {
            await _api.WithServices(async sp =>
            {
                var users = sp.GetRequiredService<UserManager<AppUser>>();
                if (await users.FindByEmailAsync(email) is not { } user) return 0;
                await sp.GetRequiredService<TenantDirectory>().SetStatusAsync(user.TenantId, TenantStatus.Suspended);
                await users.DeleteAsync(user);
                return 1;
            });
        }
    }

    [Fact]
    public async Task Liveness_and_readiness_answer_anonymously_with_each_check()
    {
        using (var live = await _client.GetAsync(CrmHealthChecks.LivePath))
        {
            Assert.Equal(HttpStatusCode.OK, live.StatusCode);
            var body = await Json(live);
            Assert.Equal("Healthy", body.GetProperty("status").GetString());
            Assert.Equal(0, body.GetProperty("checks").GetArrayLength()); // liveness checks no dependency
            Assert.Equal("no-store", live.Headers.CacheControl?.ToString());
        }

        using var ready = await _client.GetAsync(CrmHealthChecks.ReadyPath);
        Assert.Equal(HttpStatusCode.OK, ready.StatusCode);
        var report = await Json(ready);
        Assert.Equal("Healthy", report.GetProperty("status").GetString());
        var checks = report.GetProperty("checks").EnumerateArray()
            .ToDictionary(c => c.GetProperty("name").GetString()!, c => (Status: c.GetProperty("status").GetString(), Description: c.GetProperty("description").GetString()));
        Assert.Equal(new[] { "dataProtection", "database", "migrations" }, checks.Keys.Order(StringComparer.Ordinal));
        Assert.All(checks.Values, c => Assert.Equal("Healthy", c.Status));
        Assert.Equal("No pending migrations.", checks["migrations"].Description);
        var raw = await ready.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Server=", raw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("PRIVATE KEY", raw);
    }

    [Fact]
    public async Task Every_response_carries_the_security_headers()
    {
        foreach (var (method, path) in new[]
                 {
                     (HttpMethod.Get, CrmHealthChecks.ReadyPath),                  // 200
                     (HttpMethod.Get, "/api/auth/me"),                             // 401: no auto sign-in in Production
                     (HttpMethod.Post, "/api/dev/token"),                          // not mapped outside Development
                     (HttpMethod.Post, "/api/auth/login"),                         // 400: no body
                     (HttpMethod.Get, "/swagger/v1/swagger.json"),
                 })
        {
            using var response = await _client.SendAsync(new HttpRequestMessage(method, path));
            foreach (var (name, value) in SecurityHeaders.Values)
            {
                Assert.True(response.Headers.TryGetValues(name, out var values), $"{name} missing on {method} {path} ({(int)response.StatusCode})");
                Assert.Equal(value, values.Single());
            }
        }
    }

    [Fact]
    public async Task Nothing_of_Development_is_reachable()
    {
        using (var me = await _client.GetAsync("/api/auth/me"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
            Assert.False(me.Headers.Contains("X-Dev-Auto-Sign-In"));
        }
        // Not mapped outside Development: the default "signed-in staff" policy answers first (401), never a token.
        using var token = await _client.PostAsync("/api/dev/token", new StringContent("{\"user\":\"manager\"}", System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.Unauthorized, token.StatusCode);
        var body = await token.Content.ReadAsStringAsync();
        Assert.DoesNotContain("accessToken", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("exception", body, StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();
}

/// <summary>A readiness check that throws: 503, the check Unhealthy, and the exception's text never in the answer.</summary>
public sealed class FailingReadinessFactory : CrmApiFactory
{
    public const string Secret = "Password=hunter2-should-never-leak";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddHealthChecks()
            .AddCheck("broken", () => throw new InvalidOperationException($"Cannot open Server=db;{Secret}"), new[] { CrmHealthChecks.ReadyTag }));
    }
}

public sealed class ReadinessFailureTests : IClassFixture<FailingReadinessFactory>
{
    private readonly HttpClient _client;

    public ReadinessFailureTests(FailingReadinessFactory api) => _client = api.CreateClient();

    [Fact]
    public async Task A_failing_check_makes_readiness_503_without_leaking_its_error_while_liveness_stays_200()
    {
        using var ready = await _client.GetAsync(CrmHealthChecks.ReadyPath);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, ready.StatusCode);
        var raw = await ready.Content.ReadAsStringAsync();
        Assert.DoesNotContain("hunter2", raw);
        Assert.DoesNotContain("Server=", raw);
        var report = JsonDocument.Parse(raw).RootElement;
        Assert.Equal("Unhealthy", report.GetProperty("status").GetString());
        var broken = report.GetProperty("checks").EnumerateArray().Single(c => c.GetProperty("name").GetString() == "broken");
        Assert.Equal(("Unhealthy", "The check failed; see the server log."),
            (broken.GetProperty("status").GetString(), broken.GetProperty("description").GetString()));
        Assert.True(ready.Headers.Contains("X-Content-Type-Options"));

        using var live = await _client.GetAsync(CrmHealthChecks.LivePath);
        Assert.Equal(HttpStatusCode.OK, live.StatusCode);
    }
}

/// <summary>The health endpoints are anonymous, so they are rate limited per client IP.</summary>
public sealed class HealthRateLimitTests : IClassFixture<CrmApiFactory>
{
    private readonly HttpClient _client;

    public HealthRateLimitTests(CrmApiFactory api) => _client = api.CreateClient();

    [Fact]
    public async Task More_than_the_limit_in_a_minute_is_refused_with_429()
    {
        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i <= CrmHealthChecks.RequestsPerMinutePerIp; i++)
        {
            using var response = await _client.GetAsync(CrmHealthChecks.LivePath);
            statuses.Add(response.StatusCode);
        }
        Assert.All(statuses.Take(CrmHealthChecks.RequestsPerMinutePerIp), s => Assert.Equal(HttpStatusCode.OK, s));
        Assert.Equal(HttpStatusCode.TooManyRequests, statuses[^1]);
    }
}
