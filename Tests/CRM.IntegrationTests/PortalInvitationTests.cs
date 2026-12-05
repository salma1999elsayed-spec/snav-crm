using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Auth;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with captured account e-mails and high auth limits.</summary>
public sealed class CrmApiAccountFactory : CrmApiFactory
{
    public CapturingAccountEmailSender Emails { get; } = new();

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Authentication__AuthRequestsPerMinute"] = "1000",
        ["AccountRecovery__ForgotPasswordPerHourPerIp"] = "1000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.ConfigureTestServices(services => services.AddSingleton<IAccountEmailSender>(Emails));
}

/// <summary>The API allowing 2 forgot-password requests per hour and 3 auth requests per minute.</summary>
public sealed class CrmApiLowRecoveryLimitFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["AccountRecovery__ForgotPasswordPerHourPerIp"] = "2",
        ["Authentication__AuthRequestsPerMinute"] = "3",
    };
}

/// <summary>
/// Portal invitations (staff invite a contact; the contact accepts and sets a password) and forgot/reset password.
/// Each test adds its own contacts and users and removes them again.
/// </summary>
public sealed class PortalInvitationTests : IClassFixture<CrmApiAccountFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Password = "Portal-Passw0rd-123!";
    private const string OtherPassword = "Another-Passw0rd-456!";

    private readonly CrmApiAccountFactory _api;
    private readonly HttpClient _client;
    private readonly List<(string Tenant, Guid Id)> _contacts = new();
    private readonly List<string> _emails = new();

    public PortalInvitationTests(CrmApiAccountFactory api)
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
            foreach (var email in _emails)
            {
                if (await users.FindByEmailAsync(email) is { } user) await users.DeleteAsync(user); // refresh tokens cascade
            }
            return 0;
        });
        foreach (var tenant in _contacts.Select(c => c.Tenant).Distinct())
        {
            var ids = _contacts.Where(c => c.Tenant == tenant).Select(c => c.Id).ToList();
            await _api.WithDb(tenant, db => db.Set<CRM.Models.Contact>().Where(c => ids.Contains(c.Id)).ExecuteDeleteAsync());
        }
    }

    private string Manager => _api.Token();

    private string Rep => _api.Token(userId: CrmApiFactory.RepId);

    [Fact]
    public async Task Staff_invite_a_visible_contact_who_accepts_signs_in_and_reaches_the_portal()
    {
        var (contactId, email) = await AddContact(owner: CrmApiFactory.ManagerId);

        using var invite = await Invite(contactId, Manager);
        Assert.Equal(HttpStatusCode.Accepted, invite.StatusCode);
        using var body = await Json(invite);
        Assert.Equal("Invited", body.RootElement.GetProperty("status").GetString());
        var userId = body.RootElement.GetProperty("userId").GetString()!;

        var user = (await FindUser(email))!;
        Assert.Equal(userId, user.Id);
        Assert.Equal(UserType.PortalCustomer, user.UserType);
        Assert.Equal(Dev, user.TenantId);
        Assert.Equal(contactId, user.ContactId);
        Assert.False(user.EmailConfirmed);
        Assert.Null(user.PasswordHash);
        var mail = _api.Emails.Invitations.Last(m => m.Email == email);
        Assert.Equal(userId, mail.UserId);

        // Not accepted yet: no sign-in, and a portal token gets nothing.
        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(email, Password)).StatusCode);
        using (var early = await PortalMe(_api.Token(userType: "PortalCustomer", userId: userId)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, early.StatusCode);
            Assert.Equal("PortalAccessUnavailable", await Title(early));
        }

        // A weak password is refused against the full policy and does not use up the token.
        using (var weak = await Accept(userId, mail.Token, "short"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, weak.StatusCode);
            Assert.True((await Json(weak)).RootElement.GetProperty("errors").TryGetProperty("password", out _));
        }
        using (var accepted = await Accept(userId, mail.Token, Password))
        {
            Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
            Assert.Equal("Active", (await Json(accepted)).RootElement.GetProperty("status").GetString());
        }
        Assert.True((await FindUser(email))!.EmailConfirmed);

        using var login = await Login(email, Password);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var tokens = await Json(login);
        Assert.Equal("PortalCustomer", tokens.RootElement.GetProperty("userType").GetString());
        using var me = await PortalMe(tokens.RootElement.GetProperty("accessToken").GetString()!);
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        Assert.Equal(contactId, (await Json(me)).RootElement.GetProperty("contact").GetProperty("id").GetGuid());

        // The token works once; an active contact cannot be invited again.
        using (var again = await Accept(userId, mail.Token, OtherPassword))
        {
            Assert.Equal(HttpStatusCode.BadRequest, again.StatusCode);
            Assert.Equal("InvalidInvitation", await Title(again));
        }
        using var reinvite = await Invite(contactId, Manager);
        Assert.Equal(HttpStatusCode.Conflict, reinvite.StatusCode);
        Assert.Equal("PortalUserActive", await Title(reinvite));
    }

    [Fact]
    public async Task Contacts_the_caller_cannot_see_are_404_and_contacts_without_an_email_400()
    {
        var (managers, managersEmail) = await AddContact(owner: CrmApiFactory.ManagerId);
        var (dev2Contact, dev2Email) = await AddContact(owner: CrmApiFactory.ManagerId, tenant: CrmApiFactory.SecondDevTenant);
        var (noEmail, _) = await AddContact(owner: CrmApiFactory.ManagerId, email: null);

        foreach (var (contact, token) in new[] { (managers, Rep), (dev2Contact, Manager), (Guid.NewGuid(), Manager) })
        {
            using var response = await Invite(contact, token);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        using (var missing = await Invite(noEmail, Manager))
        {
            Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
            Assert.Equal("ContactHasNoEmail", await Title(missing));
        }
        Assert.Null(await FindUser(managersEmail));
        Assert.Null(await FindUser(dev2Email));

        // An admin sees every contact; a portal token or no token cannot invite.
        using (var admin = await Invite(managers, _api.Token(userId: CrmApiFactory.RepId, roles: "CRM.Admin")))
        {
            Assert.Equal(HttpStatusCode.Accepted, admin.StatusCode);
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await Invite(managers, _api.Token(userType: "PortalCustomer", userId: Guid.NewGuid().ToString()))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Invite(managers, token: null)).StatusCode);
    }

    [Fact]
    public async Task Inviting_again_before_acceptance_voids_the_previous_link()
    {
        var (contactId, email) = await AddContact(owner: CrmApiFactory.RepId);
        using var first = await Invite(contactId, Rep); // the rep's own contact
        Assert.Equal(HttpStatusCode.Accepted, first.StatusCode);
        var firstMail = _api.Emails.Invitations.Last(m => m.Email == email);

        using var second = await Invite(contactId, Rep);
        Assert.Equal(HttpStatusCode.Accepted, second.StatusCode);
        var secondMail = _api.Emails.Invitations.Last(m => m.Email == email);
        Assert.Equal(firstMail.UserId, secondMail.UserId); // the same user, not a second one
        Assert.Equal(1, await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().Users.CountAsync(u => u.ContactId == contactId)));

        using (var stale = await Accept(firstMail.UserId, firstMail.Token, Password))
        {
            Assert.Equal(HttpStatusCode.BadRequest, stale.StatusCode);
            Assert.Equal("InvalidInvitation", await Title(stale));
        }
        Assert.Equal(HttpStatusCode.OK, (await Accept(secondMail.UserId, secondMail.Token, Password)).StatusCode);

        // An invitation token is not a reset token, and the wrong user id fails too.
        using var wrongUser = await Accept(Guid.NewGuid().ToString(), secondMail.Token, Password);
        Assert.Equal(HttpStatusCode.BadRequest, wrongUser.StatusCode);
        using var asReset = await Reset(secondMail.UserId, secondMail.Token, OtherPassword);
        Assert.Equal("InvalidResetToken", await Title(asReset));
    }

    [Fact]
    public async Task An_address_of_another_account_is_409_and_an_unlinked_portal_user_is_linked()
    {
        var (staffAddress, _) = await AddContact(owner: CrmApiFactory.ManagerId, email: "rep@example.com");
        using (var conflict = await Invite(staffAddress, Manager))
        {
            Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
            Assert.Equal("EmailInUse", await Title(conflict));
        }
        Assert.Null((await FindUser("rep@example.com"))!.ContactId);

        // A portal user of this tenant with the contact's address and no contact yet: linked, nothing sent.
        var (contactId, email) = await AddContact(owner: CrmApiFactory.ManagerId);
        await CreateUser(email, UserType.PortalCustomer, Password, contactId: null);
        var invitationsBefore = _api.Emails.Invitations.Count;
        using var linked = await Invite(contactId, Manager);
        Assert.Equal(HttpStatusCode.OK, linked.StatusCode);
        Assert.Equal("Linked", (await Json(linked)).RootElement.GetProperty("status").GetString());
        Assert.Equal(contactId, (await FindUser(email))!.ContactId);
        Assert.Equal(invitationsBefore, _api.Emails.Invitations.Count);
    }

    [Fact]
    public async Task Forgot_password_gives_the_same_answer_for_every_address()
    {
        var known = await CreateUser($"inv-{Guid.NewGuid():N}@example.com", UserType.PortalCustomer, Password, contactId: null);
        var (pendingContact, pending) = await AddContact(owner: CrmApiFactory.ManagerId);
        await Invite(pendingContact, Manager); // invited, not accepted: unconfirmed

        var bodies = new List<string>();
        foreach (var email in new[] { known, $"nobody-{Guid.NewGuid():N}@example.com", "not-an-address", "", pending })
        {
            using var response = await _client.PostAsJsonAsync("/api/auth/forgot-password", new { email });
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            bodies.Add(await response.Content.ReadAsStringAsync());
        }
        Assert.Single(bodies.Distinct());
        Assert.Contains(_api.Emails.PasswordResets, m => m.Email == known);
        Assert.DoesNotContain(_api.Emails.PasswordResets, m => m.Email == pending);
    }

    [Fact]
    public async Task Reset_password_checks_token_and_policy_and_ends_every_sign_in()
    {
        var email = await CreateUser($"inv-{Guid.NewGuid():N}@example.com", UserType.PortalCustomer, Password, contactId: null);
        var refreshTokens = new List<string>();
        for (var i = 0; i < 2; i++)
        {
            using var login = await Login(email, Password);
            refreshTokens.Add((await Json(login)).RootElement.GetProperty("refreshToken").GetString()!);
        }

        await _client.PostAsJsonAsync("/api/auth/forgot-password", new { email });
        var mail = _api.Emails.PasswordResets.Last(m => m.Email == email);

        foreach (var (userId, token) in new[] { (mail.UserId, "not-the-token"), (Guid.NewGuid().ToString(), mail.Token), (mail.UserId, "") })
        {
            using var bad = await Reset(userId, token, OtherPassword);
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
            Assert.Equal("InvalidResetToken", await Title(bad));
        }
        using (var weak = await Reset(mail.UserId, mail.Token, "alllowercase-no-digits"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, weak.StatusCode);
            Assert.True((await Json(weak)).RootElement.GetProperty("errors").TryGetProperty("password", out _));
        }
        Assert.Equal(HttpStatusCode.NoContent, (await Reset(mail.UserId, mail.Token, OtherPassword)).StatusCode);

        // Every sign-in ended: the refresh tokens are revoked (reason PasswordReset) and refused.
        foreach (var refresh in refreshTokens)
        {
            using var response = await _client.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = refresh });
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
        var reasons = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().RefreshTokens
            .Where(t => t.UserId == mail.UserId).Select(t => t.RevokedReason).ToListAsync());
        Assert.Equal(2, reasons.Count);
        Assert.All(reasons, r => Assert.Equal(RefreshTokenRevokeReasons.PasswordReset, r));

        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(email, Password)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login(email, OtherPassword)).StatusCode);
        using var reused = await Reset(mail.UserId, mail.Token, "Third-Passw0rd-789!");
        Assert.Equal("InvalidResetToken", await Title(reused)); // works once
    }

    // ---- helpers ----

    private async Task<(Guid Id, string? Email)> AddContact(string owner, string tenant = Dev, string? email = "")
    {
        var id = Guid.NewGuid();
        email = email == "" ? $"inv-{id:N}@example.com" : email;
        await _api.WithDb(tenant, db =>
        {
            db.Add(new CRM.Models.Contact($"INV-{id:N}"[..20], null, null, "Invitation Test", email, null, null, null, null, null)
            { Id = id, OwnerId = owner, CreatedBy = owner });
            return db.SaveChangesAsync();
        });
        _contacts.Add((tenant, id));
        if (email is not null && email.StartsWith("inv-", StringComparison.Ordinal)) _emails.Add(email);
        return (id, email);
    }

    private Task<string> CreateUser(string email, UserType type, string password, Guid? contactId) =>
        _api.WithServices(async sp =>
        {
            var user = new AppUser
            {
                UserName = email, Email = email, EmailConfirmed = true, TenantId = Dev, UserType = type, ContactId = contactId,
            };
            Assert.True((await sp.GetRequiredService<UserManager<AppUser>>().CreateAsync(user, password)).Succeeded);
            _emails.Add(email);
            return email;
        });

    private Task<AppUser?> FindUser(string? email) =>
        _api.WithServices(sp => sp.GetRequiredService<UserManager<AppUser>>().FindByEmailAsync(email!));

    private async Task<HttpResponseMessage> Invite(Guid contactId, string? token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{Dev}/CRM/Contacts/v1/{contactId}/portal-invite");
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> PortalMe(string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/{Dev}/portal/v1/me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private Task<HttpResponseMessage> Accept(string userId, string token, string password) =>
        _client.PostAsJsonAsync("/api/auth/accept-invite", new { userId, token, password });

    private Task<HttpResponseMessage> Reset(string userId, string token, string password) =>
        _client.PostAsJsonAsync("/api/auth/reset-password", new { userId, token, password });

    private Task<HttpResponseMessage> Login(string email, string password) =>
        _client.PostAsJsonAsync("/api/auth/login", new { email, password });

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();
}

public sealed class AccountRecoveryRateLimitTests : IClassFixture<CrmApiLowRecoveryLimitFactory>
{
    private readonly HttpClient _client;

    public AccountRecoveryRateLimitTests(CrmApiLowRecoveryLimitFactory api) => _client = api.CreateClient();

    [Fact]
    public async Task Forgot_password_and_reset_password_are_rate_limited_per_ip()
    {
        for (var i = 0; i < 2; i++)
        {
            using var allowed = await _client.PostAsJsonAsync("/api/auth/forgot-password", new { email = "nobody@example.com" });
            Assert.Equal(HttpStatusCode.Accepted, allowed.StatusCode);
        }
        using (var limited = await _client.PostAsJsonAsync("/api/auth/forgot-password", new { email = "nobody@example.com" }))
        {
            Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
            Assert.NotNull(limited.Headers.RetryAfter);
        }

        // reset-password and accept-invite share the sign-in limit (3 per minute here).
        var statuses = new List<HttpStatusCode>();
        foreach (var path in new[] { "reset-password", "accept-invite", "reset-password", "accept-invite" })
        {
            using var response = await _client.PostAsJsonAsync($"/api/auth/{path}", new { userId = "x", token = "y", password = "Some-Passw0rd-123!" });
            statuses.Add(response.StatusCode);
        }
        Assert.Equal(new[] { HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.TooManyRequests }, statuses);
    }
}
