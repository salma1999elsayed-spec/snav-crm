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

/// <summary>The API with a dev password, so the dev portal user can sign in.</summary>
public sealed class CrmApiPortalFactory : CrmApiFactory
{
    public const string DevPassword = CrmApiSignInFactory.DevPassword;

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["DevAuth__UserPassword"] = DevPassword,
        ["Authentication__AuthRequestsPerMinute"] = "1000",
    };
}

/// <summary>
/// Batch 13: the customer portal. Each test links portal users to two contacts of different accounts (A and B) and
/// adds a case and an invoice to each account; everything it adds is removed again.
/// </summary>
public sealed class PortalTests : IClassFixture<CrmApiPortalFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;

    private readonly CrmApiPortalFactory _api;
    private readonly HttpClient _client;
    private readonly List<string> _users = new();
    private readonly List<Guid> _cases = new();
    private readonly List<Guid> _invoices = new();

    private (Guid Contact, Guid Account) _a;
    private (Guid Contact, Guid Account) _b;
    private string _userA = "";
    private string _userB = "";
    private Guid _caseA, _caseB, _invoiceA, _invoiceB;

    public PortalTests(CrmApiPortalFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public async Task InitializeAsync()
    {
        var contacts = await _api.WithDb(Dev, db => db.Set<CRM.Models.Contact>().AsNoTracking()
            .Where(c => c.AccountId != null).OrderBy(c => c.Code).Select(c => new { c.Id, Account = c.AccountId!.Value }).ToListAsync());
        var first = contacts[0];
        var other = contacts.First(c => c.Account != first.Account);
        _a = (first.Id, first.Account);
        _b = (other.Id, other.Account);
        _userA = await CreatePortalUser(Dev, _a.Contact);
        _userB = await CreatePortalUser(Dev, _b.Contact);
        (_caseA, _invoiceA) = await AddRecords(_a);
        (_caseB, _invoiceB) = await AddRecords(_b);
    }

    public async Task DisposeAsync()
    {
        await _api.WithDb(Dev, async db =>
            await db.Set<CRM.Models.Case>().Where(c => _cases.Contains(c.Id)).ExecuteDeleteAsync()
            + await db.Set<CRM.Models.Invoice>().Where(i => _invoices.Contains(i.Id)).ExecuteDeleteAsync());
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

    private string PortalToken(string userId, string tenant = Dev) => _api.Token(tenantId: tenant, userType: "PortalCustomer", userId: userId);

    [Fact]
    public async Task The_dev_portal_user_signs_in_and_gets_a_portal_token()
    {
        using var login = await _client.PostAsJsonAsync("/api/auth/login", new { email = "portal@example.com", password = CrmApiPortalFactory.DevPassword });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var tokens = await Json(login);
        Assert.Equal("PortalCustomer", tokens.RootElement.GetProperty("userType").GetString());
        var access = tokens.RootElement.GetProperty("accessToken").GetString()!;

        using var me = await Get("me", access);
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var devContact = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().Users
            .Where(u => u.Email == "portal@example.com").Select(u => u.ContactId).SingleAsync());
        Assert.Equal(devContact, (await Json(me)).RootElement.GetProperty("contact").GetProperty("id").GetGuid());
    }

    [Fact]
    public async Task Me_shows_the_callers_contact_and_account_only()
    {
        using var me = await Get("me", PortalToken(_userA));
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        using var json = await Json(me);
        Assert.Equal(_a.Contact, json.RootElement.GetProperty("contact").GetProperty("id").GetGuid());
        Assert.Equal(_a.Account, json.RootElement.GetProperty("account").GetProperty("id").GetGuid());
        var body = json.RootElement.GetRawText();
        Assert.DoesNotContain("ownerId", body, StringComparison.OrdinalIgnoreCase); // no internal fields
        Assert.DoesNotContain(_b.Account.ToString(), body);
    }

    [Fact]
    public async Task Cases_and_invoices_are_limited_to_the_callers_account()
    {
        var cases = await Ids("cases", PortalToken(_userA));
        Assert.Contains(_caseA, cases);
        Assert.DoesNotContain(_caseB, cases);
        var expected = await _api.WithDb(Dev, db => db.Set<CRM.Models.Case>().CountAsync(c => c.AccountId == _a.Account));
        Assert.Equal(expected, cases.Count);

        var invoices = await Ids("invoices", PortalToken(_userA));
        Assert.Contains(_invoiceA, invoices);
        Assert.DoesNotContain(_invoiceB, invoices);

        using (var own = await Get($"cases/{_caseA}", PortalToken(_userA)))
        {
            Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        }
        using var foreign = await Get($"cases/{_caseB}", PortalToken(_userA));
        Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode); // not 403: other customers' records are not revealed

        Assert.DoesNotContain(_caseA, await Ids("cases", PortalToken(_userB)));
    }

    [Fact]
    public async Task A_portal_user_opens_a_case_for_their_own_account()
    {
        using var response = await Send(HttpMethod.Post, Dev, "portal/v1/cases", PortalToken(_userA),
            new { subject = "Printer offline", description = "Since this morning", priority = "high" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var id = (await Json(response)).RootElement.GetProperty("id").GetGuid();
        _cases.Add(id);

        var saved = await _api.WithDb(Dev, db => db.Set<CRM.Models.Case>().AsNoTracking().SingleAsync(c => c.Id == id));
        Assert.Equal(_a.Account, saved.AccountId);
        Assert.Equal(_a.Contact, saved.ContactId);
        Assert.Equal("Portal", saved.Origin);
        Assert.Equal("New", saved.Status);
        Assert.Equal("High", saved.Priority);
        Assert.NotNull(saved.SlaDueDate);
        var accountOwner = await _api.WithDb(Dev, db => db.Set<CRM.Models.Account>().Where(a => a.Id == _a.Account).Select(a => a.OwnerId).SingleAsync());
        Assert.Equal(accountOwner, saved.OwnerId);

        Assert.Contains(id, await Ids("cases", PortalToken(_userA)));
        Assert.DoesNotContain(id, await Ids("cases", PortalToken(_userB)));

        using var invalid = await Send(HttpMethod.Post, Dev, "portal/v1/cases", PortalToken(_userA), new { subject = "", priority = "urgent" });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }

    [Fact]
    public async Task Portal_tokens_cannot_reach_staff_endpoints_and_staff_tokens_cannot_reach_the_portal()
    {
        using (var staffEndpoint = await Send(HttpMethod.Post, Dev, "CRM/Leads/v1/page", PortalToken(_userA), new { pageIndex = 1 }))
        {
            Assert.Equal(HttpStatusCode.Forbidden, staffEndpoint.StatusCode);
        }
        using (var adminEndpoint = await Send(HttpMethod.Get, Dev, "CRM/ApiKeys/v1", PortalToken(_userA)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, adminEndpoint.StatusCode);
        }
        using (var staffOnPortal = await Get("me", _api.Token()))
        {
            Assert.Equal(HttpStatusCode.Forbidden, staffOnPortal.StatusCode);
        }
        using (var anonymous = await Get("me", token: null))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
    }

    [Fact]
    public async Task A_portal_token_is_only_valid_for_its_own_active_tenant()
    {
        using (var mismatch = await Send(HttpMethod.Get, Dev2, "portal/v1/me", PortalToken(_userA)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, mismatch.StatusCode);
            Assert.Equal("TenantMismatch", await Title(mismatch));
        }

        // A portal user of the second dev tenant, refused while that tenant is suspended.
        var dev2Contact = await _api.WithDb(Dev2, db => db.Set<CRM.Models.Contact>().OrderBy(c => c.Code).Select(c => c.Id).FirstAsync());
        var dev2User = await CreatePortalUser(Dev2, dev2Contact);
        using (var ok = await Send(HttpMethod.Get, Dev2, "portal/v1/me", PortalToken(dev2User, Dev2)))
        {
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        }
        try
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Suspended));
            using var inactive = await Send(HttpMethod.Get, Dev2, "portal/v1/me", PortalToken(dev2User, Dev2));
            Assert.Equal(HttpStatusCode.Forbidden, inactive.StatusCode);
            Assert.Equal("TenantInactive", await Title(inactive));
        }
        finally
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Active));
        }
    }

    [Fact]
    public async Task Access_follows_the_server_side_link_not_the_token()
    {
        // A token for a user that does not exist, or whose contact link was removed, gets nothing.
        using (var ghost = await Get("me", PortalToken(Guid.NewGuid().ToString())))
        {
            Assert.Equal(HttpStatusCode.Forbidden, ghost.StatusCode);
            Assert.Equal("PortalAccessUnavailable", await Title(ghost));
        }

        var user = await CreatePortalUser(Dev, _a.Contact);
        var token = PortalToken(user);
        Assert.Equal(HttpStatusCode.OK, (await Get("me", token)).StatusCode);
        await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().Users.Where(u => u.Id == user)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.ContactId, (Guid?)null)));
        using var unlinked = await Get("cases", token);
        Assert.Equal(HttpStatusCode.Forbidden, unlinked.StatusCode);

        // A staff user's id in a portal-typed token is not a portal user either.
        using var staffId = await Get("me", PortalToken(CrmApiFactory.ManagerId));
        Assert.Equal(HttpStatusCode.Forbidden, staffId.StatusCode);
    }

    // ---- helpers ----

    private Task<string> CreatePortalUser(string tenant, Guid contactId) =>
        _api.WithServices(async sp =>
        {
            var email = $"portal-{Guid.NewGuid():N}@example.com";
            var user = new AppUser
            {
                UserName = email, Email = email, EmailConfirmed = true, TenantId = tenant,
                UserType = UserType.PortalCustomer, ContactId = contactId,
            };
            Assert.True((await sp.GetRequiredService<UserManager<AppUser>>().CreateAsync(user)).Succeeded);
            _users.Add(user.Id);
            return user.Id;
        });

    private async Task<(Guid Case, Guid Invoice)> AddRecords((Guid Contact, Guid Account) owner)
    {
        var caseId = Guid.NewGuid();
        var invoiceId = Guid.NewGuid();
        await _api.WithDb(Dev, db =>
        {
            db.Add(new CRM.Models.Case($"portal-test {caseId:N}", null, "Medium", "New", "Phone", owner.Account, owner.Contact, null) { Id = caseId, CreatedBy = "0" });
            db.Add(new CRM.Models.Invoice($"PT-{invoiceId:N}"[..20], null, owner.Account, null, "SAR", DateTime.UtcNow.Date, DateTime.UtcNow.Date.AddDays(30), 100m, null)
            { Id = invoiceId, CreatedBy = "0" });
            return db.SaveChangesAsync();
        });
        _cases.Add(caseId);
        _invoices.Add(invoiceId);
        return (caseId, invoiceId);
    }

    private async Task<List<Guid>> Ids(string path, string token)
    {
        using var response = await Get(path, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = await Json(response);
        return json.RootElement.EnumerateArray().Select(e => e.GetProperty("id").GetGuid()).ToList();
    }

    private Task<HttpResponseMessage> Get(string path, string? token) => Send(HttpMethod.Get, Dev, $"portal/v1/{path}", token);

    private async Task<HttpResponseMessage> Send(HttpMethod method, string tenant, string path, string? token, object? body = null)
    {
        using var request = new HttpRequestMessage(method, $"/api/{tenant}/{path}");
        if (body is not null) request.Content = JsonContent.Create(body);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();
}
