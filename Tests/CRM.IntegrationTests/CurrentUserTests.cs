using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Tenants;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Phase 4a: GET /api/auth/me. Users are created per test (in the dev tenants) and deleted afterwards; the second dev
/// tenant is suspended only inside a try/finally.
/// </summary>
public sealed class CurrentUserTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string AdminRole = "CRM.Admin";

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly List<string> _users = new();

    public CurrentUserTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        await _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            foreach (var id in _users)
            {
                if (await users.FindByIdAsync(id) is { } user) await users.DeleteAsync(user);
            }
            return 0;
        });
    }

    [Fact]
    public async Task Staff_get_their_profile_and_workspace_from_the_database_not_the_token()
    {
        var id = await CreateUser(Dev, UserType.InternalStaff, "Me Test Staff", AdminRole);
        // The token says another e-mail and name, and no roles: the answer follows the user row.
        var token = _api.Token(userId: id);

        using var response = await Me(token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        using var json = await Json(response);
        var root = json.RootElement;
        Assert.Equal(id, root.GetProperty("userId").GetString());
        Assert.Equal(await EmailOf(id), root.GetProperty("email").GetString());
        Assert.Equal("Me Test Staff", root.GetProperty("displayName").GetString());
        Assert.Equal("InternalStaff", root.GetProperty("userType").GetString());
        Assert.Equal(new[] { AdminRole }, root.GetProperty("roles").EnumerateArray().Select(r => r.GetString()).ToArray());
        Assert.Equal(JsonValueKind.Null, root.GetProperty("contactId").ValueKind);

        var expected = await _api.WithServices(async sp => await sp.GetRequiredService<ITenantRegistry>().FindAsync(Dev));
        var tenant = root.GetProperty("tenant");
        Assert.Equal(Dev, tenant.GetProperty("id").GetString());
        Assert.Equal(expected!.Name, tenant.GetProperty("name").GetString());
        Assert.Equal(expected.Slug, tenant.GetProperty("slug").GetString());
        Assert.Equal("Active", tenant.GetProperty("status").GetString());
    }

    [Fact]
    public async Task A_portal_user_gets_their_contact_and_no_roles()
    {
        var contact = Guid.NewGuid();
        var id = await CreateUser(Dev, UserType.PortalCustomer, "Me Test Customer", contactId: contact);

        using var response = await Me(_api.Token(userType: "PortalCustomer", userId: id));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = await Json(response);
        Assert.Equal("PortalCustomer", json.RootElement.GetProperty("userType").GetString());
        Assert.Equal(contact, json.RootElement.GetProperty("contactId").GetGuid());
        Assert.Empty(json.RootElement.GetProperty("roles").EnumerateArray());
        Assert.Equal(Dev, json.RootElement.GetProperty("tenant").GetProperty("id").GetString());
    }

    [Fact]
    public async Task Without_a_valid_token_or_with_an_api_key_it_is_401()
    {
        using (var anonymous = await Me(token: null))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        using (var garbage = await Me("not-a-token"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, garbage.StatusCode);
        }
        using (var expired = await Me(_api.HandMadeToken(new Dictionary<string, object>
               {
                   ["sub"] = CrmApiFactory.ManagerId, ["tid"] = Dev, ["utype"] = "InternalStaff",
               }, expires: DateTime.UtcNow.AddMinutes(-5))))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
        }
        using var request = new HttpRequestMessage(HttpMethod.Get, CurrentUserEndpoint.Path);
        request.Headers.Add("X-Api-Key", "mcrm_not-a-real-key");
        using var apiKey = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Unauthorized, apiKey.StatusCode);
    }

    [Fact]
    public async Task A_token_that_no_longer_matches_its_user_is_401_UserUnavailable()
    {
        var id = await CreateUser(Dev, UserType.InternalStaff, "Me Test Changing");

        using (var otherTenant = await Me(_api.Token(tenantId: Dev2, userId: id)))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, otherTenant.StatusCode);
            Assert.Equal("UserUnavailable", await Title(otherTenant));
        }
        using (var otherType = await Me(_api.Token(userType: "PortalCustomer", userId: id)))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, otherType.StatusCode);
        }

        var token = _api.Token(userId: id);
        Assert.Equal(HttpStatusCode.OK, (await Me(token)).StatusCode);
        await _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            await users.DeleteAsync((await users.FindByIdAsync(id))!);
            return 0;
        });
        using var deleted = await Me(token);
        Assert.Equal(HttpStatusCode.Unauthorized, deleted.StatusCode);
        Assert.Equal("UserUnavailable", await Title(deleted));
    }

    [Fact]
    public async Task A_user_of_a_suspended_workspace_gets_403_TenantInactive()
    {
        var id = await CreateUser(Dev2, UserType.InternalStaff, "Me Test Dev2");
        var token = _api.Token(tenantId: Dev2, userId: id);
        Assert.Equal(HttpStatusCode.OK, (await Me(token)).StatusCode);
        try
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Suspended));
            using var suspended = await Me(token);
            Assert.Equal(HttpStatusCode.Forbidden, suspended.StatusCode);
            Assert.Equal("TenantInactive", await Title(suspended));
        }
        finally
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Active));
        }
    }

    [Fact]
    public async Task The_workspace_comes_from_the_token_and_user_never_from_the_request()
    {
        var id = await CreateUser(Dev, UserType.InternalStaff, "Me Test Tenant");
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{CurrentUserEndpoint.Path}?tenant={Dev2}&tenantId={Dev2}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: id));
        request.Headers.Add("X-Tenant-Id", Dev2);
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = await Json(response);
        Assert.Equal(Dev, json.RootElement.GetProperty("tenant").GetProperty("id").GetString());

        // There is no tenant-prefixed variant.
        using var prefixed = await _client.SendAsync(new HttpRequestMessage(HttpMethod.Get, $"/api/{Dev2}/auth/me")
        {
            Headers = { Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: id)) },
        });
        Assert.NotEqual(HttpStatusCode.OK, prefixed.StatusCode);
    }

    // ---- helpers ----

    private Task<string> CreateUser(string tenant, UserType type, string displayName, string? role = null, Guid? contactId = null) =>
        _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            var email = $"me-{Guid.NewGuid():N}@example.com";
            var user = new AppUser
            {
                UserName = email, Email = email, EmailConfirmed = true, TenantId = tenant, UserType = type,
                DisplayName = displayName, ContactId = contactId,
            };
            Assert.True((await users.CreateAsync(user)).Succeeded);
            _users.Add(user.Id);
            if (role is not null)
            {
                var roles = sp.GetRequiredService<RoleManager<IdentityRole>>();
                if (!await roles.RoleExistsAsync(role)) Assert.True((await roles.CreateAsync(new IdentityRole(role))).Succeeded);
                Assert.True((await users.AddToRoleAsync(user, role)).Succeeded);
            }
            return user.Id;
        });

    private Task<string?> EmailOf(string id) =>
        _api.WithServices(async sp => (await sp.GetRequiredService<UserManager<AppUser>>().FindByIdAsync(id))?.Email);

    private Task<HttpResponseMessage> Me(string? token) => CurrentUserCalls.Me(_client, token);

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();
}

/// <summary>/api/auth/me is outside the sign-in rate limit (3 a minute here), and works for the auto-sign-in user.</summary>
public sealed class CurrentUserRateLimitTests : IClassFixture<CrmApiLowRateLimitFactory>
{
    private readonly CrmApiLowRateLimitFactory _api;
    private readonly HttpClient _client;

    public CurrentUserRateLimitTests(CrmApiLowRateLimitFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task Me_is_not_rate_limited_with_the_anonymous_auth_endpoints()
    {
        var token = _api.Token();
        for (var i = 0; i < 3; i++)
        {
            using var allowed = await _client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = "x" });
            Assert.Equal(HttpStatusCode.NoContent, allowed.StatusCode);
        }
        using (var limited = await _client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = "x" }))
        {
            Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        }
        for (var i = 0; i < 6; i++)
        {
            using var me = await CurrentUserCalls.Me(_client, token);
            Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        }
    }
}

public sealed class CurrentUserAutoSignInTests : IClassFixture<CrmApiAutoSignInFactory>
{
    private readonly HttpClient _client;

    public CurrentUserAutoSignInTests(CrmApiAutoSignInFactory api) => _client = api.CreateClient();

    [Fact]
    public async Task With_dev_auto_sign_in_a_request_without_a_token_is_the_dev_user()
    {
        using var response = await CurrentUserCalls.Me(_client, token: null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(CrmApiFactory.ManagerId, json.RootElement.GetProperty("userId").GetString());
        Assert.Equal("manager@example.com", json.RootElement.GetProperty("email").GetString());
        Assert.Equal(CrmApiFactory.DevTenant, json.RootElement.GetProperty("tenant").GetProperty("id").GetString());
    }
}

public sealed class AdminAutoSignInTests : IClassFixture<CrmApiAdminAutoSignInFactory>
{
    private readonly CrmApiAdminAutoSignInFactory _api;
    private readonly HttpClient _client;

    public AdminAutoSignInTests(CrmApiAdminAutoSignInFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task DevAuth_AutoSignInUser_admin_is_a_workspace_admin_with_a_CRM_profile()
    {
        using (var response = await CurrentUserCalls.Me(_client, token: null))
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("admin", response.Headers.GetValues("X-Dev-Auto-SignIn").Single());
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal(DevSeed.DevAuth.AdminUserId, json.RootElement.GetProperty("userId").GetString());
            Assert.Equal("InternalStaff", json.RootElement.GetProperty("userType").GetString());
            Assert.Equal(new[] { "CRM.Admin" }, json.RootElement.GetProperty("roles").EnumerateArray().Select(r => r.GetString()).ToArray());
            Assert.Equal(CrmApiFactory.DevTenant, json.RootElement.GetProperty("tenant").GetProperty("id").GetString());
        }

        // An admin-only endpoint answers.
        using (var audit = await _client.GetAsync($"/api/{CrmApiFactory.DevTenant}/CRM/AuditLog/v1"))
        {
            Assert.Equal(HttpStatusCode.OK, audit.StatusCode);
        }

        Assert.Equal(1, await _api.WithDb(CrmApiFactory.DevTenant, db =>
            db.Set<CRM.UserManagement.Models.UserManagement>().CountAsync(u => u.UserId == DevSeed.DevAuth.AdminUserId)));
    }
}

internal static class CurrentUserCalls
{
    public static async Task<HttpResponseMessage> Me(HttpClient client, string? token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, CurrentUserEndpoint.Path);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await client.SendAsync(request);
    }
}
