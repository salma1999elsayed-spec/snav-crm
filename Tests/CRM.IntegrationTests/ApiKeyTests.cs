using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Auth.ApiKeys;
using CRM.Tenants;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Batch 11: API keys (X-Api-Key) and the public web-to-lead endpoint. Keys are created per test; leads the tests
/// create are deleted again.
/// </summary>
public sealed class ApiKeyTests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public ApiKeyTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    /// <summary>The dev manager acting as a workspace admin (role in the token).</summary>
    private string AdminToken => _api.Token(userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    [Fact]
    public async Task An_admin_creates_a_key_that_is_shown_once_and_stored_only_as_a_hash()
    {
        using var response = await CreateKey(new { name = "Website form", scopes = new[] { "leads:create" } });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
        using var json = await Json(response);
        var key = json.RootElement.GetProperty("key").GetString()!;
        var view = json.RootElement.GetProperty("apiKey");
        var prefix = view.GetProperty("prefix").GetString()!;

        Assert.Matches("^mcrm_[0-9a-f]{10}_[A-Za-z0-9_-]{43}$", key);
        Assert.StartsWith(prefix + "_", key);
        Assert.Equal(CrmApiFactory.ManagerId, view.GetProperty("ownerUserId").GetString()); // default: the creator
        Assert.Equal("Active", view.GetProperty("status").GetString());
        Assert.True(view.GetProperty("expiresAt").GetDateTime() > DateTime.UtcNow.AddDays(360));

        var stored = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().ApiKeys.AsNoTracking().SingleAsync(k => k.Prefix == prefix));
        Assert.Equal(ApiKeyService.Hash(key), stored.KeyHash);
        Assert.Equal(Dev, stored.TenantId);
        Assert.DoesNotContain(key[(prefix.Length + 1)..], stored.KeyHash + stored.Prefix + stored.Name);

        // The list never shows the key or its hash.
        using var list = await Admin(HttpMethod.Get, "ApiKeys/v1");
        var listed = await list.Content.ReadAsStringAsync();
        Assert.Contains(prefix, listed);
        Assert.DoesNotContain(key, listed);
        Assert.DoesNotContain(stored.KeyHash, listed, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Only_workspace_admins_manage_keys_and_input_is_validated()
    {
        using (var notAdmin = await Send(HttpMethod.Get, Dev, "ApiKeys/v1", bearer: _api.Token()))
        {
            Assert.Equal(HttpStatusCode.Forbidden, notAdmin.StatusCode);
        }
        using (var anonymous = await Send(HttpMethod.Get, Dev, "ApiKeys/v1"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        using var invalid = await CreateKey(new
        {
            name = "",
            scopes = new[] { "everything" },
            allowedOrigins = new[] { "https://shop.example.com/contact" },
            expiresInDays = 5000,
            rateLimitPerMinute = 0,
            leadOwnerUserId = Guid.NewGuid().ToString(),
        });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var invalidBody = await invalid.Content.ReadAsStringAsync();
        Assert.True(JsonDocument.Parse(invalidBody).RootElement.TryGetProperty("errors", out var errors), invalidBody);
        foreach (var field in new[] { "name", "scopes", "allowedOrigins", "expiresInDays", "rateLimitPerMinute", "leadOwnerUserId" })
        {
            Assert.True(errors.TryGetProperty(field, out _), $"no error for {field}");
        }
    }

    [Fact]
    public async Task A_web_form_creates_a_lead_in_the_keys_tenant_owned_by_the_keys_owner()
    {
        var key = await NewKey(leadOwner: CrmApiFactory.RepId);
        var email = $"web-{Guid.NewGuid():N}@example.com";
        try
        {
            using var response = await WebToLead(Dev, key, email);
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            Assert.Equal("received", (await Json(response)).RootElement.GetProperty("status").GetString());

            var lead = await _api.WithDb(Dev, db => db.Set<CRM.Models.Lead>().AsNoTracking().Include(l => l.LeadSource).SingleAsync(l => l.Email == email));
            Assert.Equal(CrmApiFactory.RepId, lead.OwnerId);
            Assert.Equal(Dev, lead.TenantId);
            Assert.StartsWith("apikey:", lead.CreatedBy);
            Assert.Equal("Web", lead.LeadSource?.Description);

            var lastUsed = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().ApiKeys.AsNoTracking()
                .Where(k => k.Prefix == ApiKeyService.PrefixOf(key)).Select(k => k.LastUsedAt).SingleAsync());
            Assert.NotNull(lastUsed);

            // The same person again: the same answer, and no second lead.
            using var again = await WebToLead(Dev, key, email);
            Assert.Equal(HttpStatusCode.Accepted, again.StatusCode);
            Assert.Equal(1, await _api.WithDb(Dev, db => db.Set<CRM.Models.Lead>().CountAsync(l => l.Email == email)));
        }
        finally
        {
            await DeleteLeads(email);
        }
    }

    [Fact]
    public async Task Bad_revoked_and_expired_keys_are_401()
    {
        var key = await NewKey();
        var prefix = ApiKeyService.PrefixOf(key)!;
        var badKeys = new[]
        {
            "not-a-key",
            ApiKeyService.Generate().Key,                    // well formed, unknown
            $"{prefix}_{new string('A', 43)}",               // right prefix, wrong secret
        };
        foreach (var bad in badKeys)
        {
            using var response = await WebToLead(Dev, bad, "x@example.com");
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("InvalidApiKey", await Title(response));
        }
        using (var none = await WebToLead(Dev, key: null, "x@example.com"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, none.StatusCode);
        }

        // Expired.
        await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().ApiKeys.Where(k => k.Prefix == prefix)
            .ExecuteUpdateAsync(s => s.SetProperty(k => k.ExpiresAt, DateTime.UtcNow.AddMinutes(-1))));
        using (var expired = await WebToLead(Dev, key, "x@example.com"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
            Assert.Equal("InvalidApiKey", await Title(expired));
        }

        // Revoked through the admin API.
        var other = await NewKey();
        var id = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().ApiKeys
            .Where(k => k.Prefix == ApiKeyService.PrefixOf(other)).Select(k => k.Id).SingleAsync());
        using (var revoke = await Admin(HttpMethod.Delete, $"ApiKeys/v1/{id}"))
        {
            Assert.Equal(HttpStatusCode.NoContent, revoke.StatusCode);
        }
        using (var revoked = await WebToLead(Dev, other, "x@example.com"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, revoked.StatusCode);
        }
        using var listed = await Admin(HttpMethod.Get, "ApiKeys/v1");
        Assert.Contains(id.ToString(), await listed.Content.ReadAsStringAsync());
        using (var unknown = await Admin(HttpMethod.Delete, $"ApiKeys/v1/{Guid.NewGuid()}"))
        {
            Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        }
    }

    [Fact]
    public async Task A_key_only_works_for_its_own_active_tenant()
    {
        var devKey = await NewKey();
        using (var mismatch = await WebToLead(Dev2, devKey, "x@example.com"))
        {
            Assert.Equal(HttpStatusCode.Forbidden, mismatch.StatusCode);
            Assert.Equal("TenantMismatch", await Title(mismatch));
        }

        // A key of the second dev tenant, refused once that tenant is suspended.
        var (ownerEmail, dev2Key) = await Dev2Key();
        var email = $"web-{Guid.NewGuid():N}@example.com";
        try
        {
            using (var ok = await WebToLead(Dev2, dev2Key, email))
            {
                Assert.Equal(HttpStatusCode.Accepted, ok.StatusCode);
            }
            Assert.Equal(0, await _api.WithDb(Dev, db => db.Set<CRM.Models.Lead>().CountAsync(l => l.Email == email))); // not in dev
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Suspended));
            using var inactive = await WebToLead(Dev2, dev2Key, $"web-{Guid.NewGuid():N}@example.com");
            Assert.Equal(HttpStatusCode.Forbidden, inactive.StatusCode);
            Assert.Equal("TenantInactive", await Title(inactive));
        }
        finally
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Active));
            await DeleteLeads(email, Dev2);
            await _api.WithServices(async sp =>
            {
                var users = sp.GetRequiredService<UserManager<AppUser>>();
                return await users.FindByEmailAsync(ownerEmail) is { } user && (await users.DeleteAsync(user)).Succeeded;
            });
        }
    }

    [Fact]
    public async Task A_key_without_the_scope_is_403_and_a_key_is_refused_on_staff_endpoints()
    {
        var (key, prefix) = ApiKeyService.Generate();
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<AuthDbContext>();
            db.ApiKeys.Add(new ApiKey
            {
                Id = Guid.NewGuid(), TenantId = Dev, Name = "no scopes", Prefix = prefix, KeyHash = ApiKeyService.Hash(key),
                Scopes = "", AllowedOrigins = "", RateLimitPerMinute = 60, OwnerUserId = CrmApiFactory.ManagerId,
                CreatedByUserId = CrmApiFactory.ManagerId, CreatedAt = DateTime.UtcNow, ExpiresAt = DateTime.UtcNow.AddDays(1),
            });
            return await db.SaveChangesAsync();
        });
        using (var noScope = await WebToLead(Dev, key, "x@example.com"))
        {
            Assert.Equal(HttpStatusCode.Forbidden, noScope.StatusCode);
        }

        var scoped = await NewKey();
        using var staffEndpoint = await Send(HttpMethod.Post, Dev, "Leads/v1/page", apiKey: scoped, body: new { pageIndex = 1 });
        Assert.Equal(HttpStatusCode.Forbidden, staffEndpoint.StatusCode);
    }

    [Fact]
    public async Task A_key_with_allowed_origins_only_works_from_them()
    {
        var key = await NewKey(origins: new[] { "https://Shop.Example.com" });
        var emails = new List<string>();
        try
        {
            foreach (var (origin, referer, expected) in new (string?, string?, HttpStatusCode)[]
            {
                (null, null, HttpStatusCode.Forbidden),                                      // no origin at all
                ("https://evil.example.com", null, HttpStatusCode.Forbidden),
                ("http://shop.example.com", null, HttpStatusCode.Forbidden),                 // other scheme
                ("https://shop.example.com", null, HttpStatusCode.Accepted),
                (null, "https://shop.example.com/contact?x=1", HttpStatusCode.Accepted),     // origin of Referer
                (null, "https://evil.example.com/shop.example.com", HttpStatusCode.Forbidden),
            })
            {
                var email = $"web-{Guid.NewGuid():N}@example.com";
                emails.Add(email);
                using var response = await WebToLead(Dev, key, email, origin, referer);
                Assert.True(expected == response.StatusCode, $"{origin}/{referer}: {response.StatusCode}");
                if (expected == HttpStatusCode.Forbidden)
                {
                    Assert.Equal("OriginNotAllowed", await Title(response));
                }
            }
        }
        finally
        {
            foreach (var email in emails) await DeleteLeads(email);
        }
    }

    [Fact]
    public async Task Each_key_has_its_own_rate_limit()
    {
        var limited = await NewKey(rateLimitPerMinute: 2);
        var other = await NewKey(rateLimitPerMinute: 2);
        var emails = Enumerable.Range(0, 4).Select(_ => $"web-{Guid.NewGuid():N}@example.com").ToList();
        try
        {
            Assert.Equal(HttpStatusCode.Accepted, (await WebToLead(Dev, limited, emails[0])).StatusCode);
            Assert.Equal(HttpStatusCode.Accepted, (await WebToLead(Dev, limited, emails[1])).StatusCode);
            using var third = await WebToLead(Dev, limited, emails[2]);
            Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
            Assert.Equal(HttpStatusCode.Accepted, (await WebToLead(Dev, other, emails[3])).StatusCode); // another key is not affected
        }
        finally
        {
            foreach (var email in emails) await DeleteLeads(email);
        }
    }

    [Fact]
    public async Task An_invalid_submission_is_a_400()
    {
        var key = await NewKey();
        using var request = WebToLeadRequest(Dev, key, new { firstName = "", lastName = "", company = "", email = "not-an-email" });
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // ---- helpers ----

    private Task<HttpResponseMessage> CreateKey(object body) => Admin(HttpMethod.Post, "ApiKeys/v1", body);

    private async Task<string> NewKey(string? leadOwner = null, string[]? origins = null, int? rateLimitPerMinute = null)
    {
        using var response = await CreateKey(new
        {
            name = "test key",
            scopes = new[] { "leads:create" },
            allowedOrigins = origins,
            rateLimitPerMinute,
            leadOwnerUserId = leadOwner,
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.GetProperty("key").GetString()!;
    }

    /// <summary>A staff user of the second dev tenant and a leads:create key it owns.</summary>
    private Task<(string OwnerEmail, string Key)> Dev2Key() =>
        _api.WithServices(async sp =>
        {
            var email = $"dev2-owner-{Guid.NewGuid():N}@example.com";
            var user = new AppUser { UserName = email, Email = email, EmailConfirmed = true, TenantId = Dev2, UserType = UserType.InternalStaff };
            Assert.True((await sp.GetRequiredService<UserManager<AppUser>>().CreateAsync(user)).Succeeded);
            var (errors, created) = await sp.GetRequiredService<ApiKeyService>().CreateAsync(Dev2, user.Id,
                new CreateApiKeyRequest("dev2 form", new[] { "leads:create" }, null, null, null, null), default);
            Assert.Null(errors);
            return (email, created!.Key);
        });

    private Task<HttpResponseMessage> WebToLead(string tenant, string? key, string email, string? origin = null, string? referer = null)
    {
        var request = WebToLeadRequest(tenant, key, new { firstName = "Web", lastName = "Visitor", company = "Example Visitor Co", email });
        if (origin is not null) request.Headers.Add("Origin", origin);
        if (referer is not null) request.Headers.Referrer = new Uri(referer);
        return SendAndDispose(request);
    }

    private static HttpRequestMessage WebToLeadRequest(string tenant, string? key, object body)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{tenant}/CRM/WebToLead/v1") { Content = JsonContent.Create(body) };
        if (key is not null) request.Headers.Add("X-Api-Key", key);
        return request;
    }

    private Task<HttpResponseMessage> Admin(HttpMethod method, string path, object? body = null) =>
        Send(method, Dev, path, bearer: AdminToken, body: body);

    private Task<HttpResponseMessage> Send(HttpMethod method, string tenant, string path, string? bearer = null, string? apiKey = null, object? body = null)
    {
        var request = new HttpRequestMessage(method, $"/api/{tenant}/CRM/{path}");
        if (body is not null) request.Content = JsonContent.Create(body);
        if (bearer is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        if (apiKey is not null) request.Headers.Add("X-Api-Key", apiKey);
        return SendAndDispose(request);
    }

    private async Task<HttpResponseMessage> SendAndDispose(HttpRequestMessage request)
    {
        using (request)
        {
            return await _client.SendAsync(request);
        }
    }

    private Task DeleteLeads(string email, string tenant = Dev) =>
        _api.WithDb(tenant, db => db.Set<CRM.Models.Lead>().Where(l => l.Email == email).ExecuteDeleteAsync());

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();
}
