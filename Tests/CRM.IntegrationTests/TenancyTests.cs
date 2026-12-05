using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Tenants;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with a long tenant cache, so tests decide when it is invalidated.</summary>
public sealed class CrmApiLongTenantCacheFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Tenancy__CacheSeconds"] = "600",
        ["Authentication__AuthRequestsPerMinute"] = "1000",
    };
}

/// <summary>The API with a one-second tenant cache.</summary>
public sealed class CrmApiShortTenantCacheFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Tenancy__CacheSeconds"] = "1",
    };
}

/// <summary>
/// Batch 9: tenants come from platform.Tenant (seeded from the "Tenants" section in Development), with a cached
/// registry. Unknown tenant → 400, inactive tenant → 403 TenantInactive, REST takes the tenant from the URL only.
/// Every test that changes a tenant's status puts it back.
/// </summary>
public sealed class TenancyTests : IClassFixture<CrmApiLongTenantCacheFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;

    private readonly CrmApiLongTenantCacheFactory _api;
    private readonly HttpClient _client;

    public TenancyTests(CrmApiLongTenantCacheFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string Dev2Admin => _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
    private string DevAdmin => _api.Token(tenantId: Dev, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

    [Fact]
    public async Task The_dev_tenants_are_rows_of_the_tenant_table()
    {
        var tenants = await _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>()
            .Set<TenantRecord>().AsNoTracking().ToDictionaryAsync(t => t.Id.ToString()));

        Assert.Equal("dev", tenants[Dev].Slug);
        Assert.Equal("dev2", tenants[Dev2].Slug);
        Assert.All(new[] { tenants[Dev], tenants[Dev2] }, t => Assert.Equal(TenantStatus.Active, t.Status));
        Assert.DoesNotContain(CrmApiFactory.OtherTenant, tenants.Keys);

        var active = await _api.WithServices(sp => sp.GetRequiredService<ITenantRegistry>().GetActiveAsync());
        Assert.Contains(active, t => t.Id == Dev);
        Assert.Contains(active, t => t.Id == Dev2);
    }

    [Fact]
    public async Task The_second_dev_tenant_is_seeded_and_isolated()
    {
        var (dev2Accounts, dev2States) = await _api.WithDb(Dev2, async db => (
            await db.Set<CRM.Models.Account>().CountAsync(),
            await db.Set<CRM.OpportunityState.Models.OpportunityState>().CountAsync()));
        var devAccounts = await _api.WithDb(Dev, db => db.Set<CRM.Models.Account>().CountAsync());
        Assert.True(dev2Accounts > 0);
        Assert.Equal(4, dev2States);

        // Each tenant's admin sees exactly that tenant's rows.
        Assert.Equal(dev2Accounts, await AccountsTotal(Dev2, Dev2Admin));
        Assert.Equal(devAccounts, await AccountsTotal(Dev, DevAdmin));
        Assert.NotEqual(devAccounts, dev2Accounts);

        // A token is valid for its own tenant only.
        using var devTokenOnDev2 = await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", _api.Token(), PageBody);
        Assert.Equal(HttpStatusCode.Forbidden, devTokenOnDev2.StatusCode);
        Assert.Equal("TenantMismatch", await Title(devTokenOnDev2));
        using var dev2TokenOnDev = await Send(HttpMethod.Post, Dev, "Accounts/v1/page", Dev2Admin, PageBody);
        Assert.Equal(HttpStatusCode.Forbidden, dev2TokenOnDev.StatusCode);
    }

    [Theory]
    [InlineData(TenantStatus.Suspended, "suspended")]
    [InlineData(TenantStatus.PendingVerification, "verification")]
    public async Task An_inactive_tenant_gets_403_TenantInactive_until_it_is_active_again(TenantStatus status, string reason)
    {
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody)).StatusCode);
        try
        {
            Assert.True(await SetStatus(Dev2, status));
            using var response = await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.Equal("TenantInactive", await Title(response));
            Assert.Contains(reason, await Detail(response));

            // Not in the active list (startup seeding and background jobs skip it).
            var active = await _api.WithServices(sp => sp.GetRequiredService<ITenantRegistry>().GetActiveAsync());
            Assert.DoesNotContain(active, t => t.Id == Dev2);
        }
        finally
        {
            await SetStatus(Dev2, TenantStatus.Active);
        }
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody)).StatusCode);
    }

    [Fact]
    public async Task Lookups_are_cached_until_invalidated()
    {
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody)).StatusCode);
        try
        {
            // Changed behind the registry's back: the cached "Active" still answers.
            await SetStatusInDatabaseOnly(Dev2, TenantStatus.Suspended);
            Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody)).StatusCode);

            _api.Services.GetRequiredService<ITenantRegistry>().Invalidate(Dev2);
            Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody)).StatusCode);
        }
        finally
        {
            await SetStatus(Dev2, TenantStatus.Active);
        }
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Post, Dev2, "Accounts/v1/page", Dev2Admin, PageBody)).StatusCode);
    }

    [Theory]
    [InlineData("8f1d2a3b-0000-4000-8000-00000000abcd")] // a GUID no tenant has
    [InlineData("not-a-guid")]
    public async Task An_unknown_tenant_is_still_400_TenantRequired(string tenant)
    {
        using var response = await Send(HttpMethod.Post, tenant, "Accounts/v1/page",
            _api.Token(tenantId: tenant, userId: Guid.NewGuid().ToString()), PageBody);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("TenantRequired", await Title(response));
    }

    [Fact]
    public async Task REST_ignores_the_X_Tenant_Id_header()
    {
        var devAccounts = await AccountsTotal(Dev, DevAdmin);
        using var request = Request(HttpMethod.Post, Dev, "Accounts/v1/page", DevAdmin, PageBody);
        request.Headers.Add("X-Tenant-Id", Dev2); // ignored: the URL's tenant applies
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(devAccounts, await TotalItems(response));
    }

    [Theory]
    [InlineData("application/json", null)]
    [InlineData(null, null)]
    [InlineData("application/grpc", Dev2)]
    [InlineData("application/grpc+proto", Dev2)]
    public void Only_gRPC_calls_take_the_tenant_from_the_header(string? contentType, string? expected)
    {
        var http = new DefaultHttpContext();
        http.Request.ContentType = contentType;
        http.Request.Headers["X-Tenant-Id"] = Dev2;
        var provider = new BuildingBlocks.Web.CurrentTenantAndUserProvider(
            new HttpContextAccessor { HttpContext = http }, new AsyncLocalTenantScope());

        Assert.Equal(expected, provider.GetCurrentTenantId());
    }

    [Fact]
    public async Task Users_of_an_inactive_tenant_cannot_sign_in_or_refresh()
    {
        var email = $"tenancy-test-{Guid.NewGuid():N}@example.com";
        var password = $"Pw-{Guid.NewGuid():N}";
        await _api.WithServices(async sp => (await sp.GetRequiredService<UserManager<AppUser>>().CreateAsync(new AppUser
        {
            UserName = email, Email = email, EmailConfirmed = true, TenantId = Dev2, UserType = UserType.InternalStaff,
        }, password)).Succeeded);
        try
        {
            using var login = await _client.PostAsJsonAsync("/api/auth/login", new { email, password });
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
            using var tokens = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
            var refresh = tokens.RootElement.GetProperty("refreshToken").GetString();

            await SetStatus(Dev2, TenantStatus.Suspended);
            using var refused = await _client.PostAsJsonAsync("/api/auth/login", new { email, password });
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
            Assert.Equal("TenantInactive", await Title(refused));
            using var refreshRefused = await _client.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = refresh });
            Assert.Equal(HttpStatusCode.Forbidden, refreshRefused.StatusCode);
        }
        finally
        {
            await SetStatus(Dev2, TenantStatus.Active);
            await _api.WithServices(async sp =>
            {
                var users = sp.GetRequiredService<UserManager<AppUser>>();
                return await users.FindByEmailAsync(email) is { } user ? (await users.DeleteAsync(user)).Succeeded : false;
            });
        }
    }

    // ---- helpers ----

    private const string PageBody = """{"pageIndex":1,"pageSize":1}""";

    private Task<bool> SetStatus(string tenant, TenantStatus status) =>
        _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(tenant, status));

    private Task<int> SetStatusInDatabaseOnly(string tenant, TenantStatus status) =>
        _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<TenantRecord>()
            .Where(t => t.Id == Guid.Parse(tenant)).ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, status)));

    private async Task<int> AccountsTotal(string tenant, string token)
    {
        using var response = await Send(HttpMethod.Post, tenant, "Accounts/v1/page", token, PageBody);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await TotalItems(response);
    }

    private static async Task<int> TotalItems(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("pageInfo").GetProperty("totalItems").GetInt32();
    }

    private static async Task<string?> Title(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("title").GetString();
    }

    private static async Task<string> Detail(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("detail").GetString() ?? string.Empty;
    }

    private static HttpRequestMessage Request(HttpMethod method, string tenant, string path, string token, string? body)
    {
        var request = new HttpRequestMessage(method, $"/api/{tenant}/CRM/{path}");
        if (body is not null)
        {
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        }
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return request;
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string tenant, string path, string token, string? body = null)
    {
        using var request = Request(method, tenant, path, token, body);
        return await _client.SendAsync(request);
    }
}

public sealed class TenantCacheExpiryTests : IClassFixture<CrmApiShortTenantCacheFactory>
{
    private readonly CrmApiShortTenantCacheFactory _api;

    public TenantCacheExpiryTests(CrmApiShortTenantCacheFactory api) => _api = api;

    [Fact]
    public async Task A_status_changed_elsewhere_shows_once_the_cache_entry_expires()
    {
        var registry = _api.Services.GetRequiredService<ITenantRegistry>();
        Assert.True((await registry.FindAsync(CrmApiFactory.SecondDevTenant))!.IsActive);
        try
        {
            await SetInDatabase(TenantStatus.Suspended);
            Assert.True((await registry.FindAsync(CrmApiFactory.SecondDevTenant))!.IsActive); // still cached
            await Task.Delay(TimeSpan.FromMilliseconds(1500));
            Assert.Equal(TenantStatus.Suspended, (await registry.FindAsync(CrmApiFactory.SecondDevTenant))!.Status);
        }
        finally
        {
            await SetInDatabase(TenantStatus.Active);
            registry.Invalidate(CrmApiFactory.SecondDevTenant);
        }
    }

    private Task<int> SetInDatabase(TenantStatus status) =>
        _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<TenantRecord>()
            .Where(t => t.Id == Guid.Parse(CrmApiFactory.SecondDevTenant)).ExecuteUpdateAsync(s => s.SetProperty(t => t.Status, status)));
}
