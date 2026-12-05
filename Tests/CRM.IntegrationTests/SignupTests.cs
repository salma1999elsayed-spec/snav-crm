using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Tenants;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.Internal;
using Microsoft.Extensions.Options;

namespace MyCrm.IntegrationTests;

/// <summary>Captures the account e-mails instead of logging them.</summary>
public sealed class CapturingAccountEmailSender : IAccountEmailSender
{
    public sealed record Confirmation(string Email, string UserId, string TenantId, string Slug, string Token);

    public ConcurrentQueue<Confirmation> Confirmations { get; } = new();

    public ConcurrentQueue<string> ExistingAccountNotices { get; } = new();

    public Task SendSignupConfirmationAsync(AppUser user, TenantInfo tenant, string token, CancellationToken cancellationToken)
    {
        Confirmations.Enqueue(new(user.Email!, user.Id, tenant.Id, tenant.Slug, token));
        return Task.CompletedTask;
    }

    public Task SendSignupForExistingAccountAsync(AppUser existing, CancellationToken cancellationToken)
    {
        ExistingAccountNotices.Enqueue(existing.Email!);
        return Task.CompletedTask;
    }

    public sealed record TokenMail(string Email, string UserId, string Token);

    public ConcurrentQueue<TokenMail> Invitations { get; } = new();

    public ConcurrentQueue<TokenMail> PasswordResets { get; } = new();

    public Task SendPortalInvitationAsync(AppUser user, TenantInfo tenant, string token, CancellationToken cancellationToken)
    {
        Invitations.Enqueue(new(user.Email!, user.Id, token));
        return Task.CompletedTask;
    }

    public Task SendPasswordResetAsync(AppUser user, string token, CancellationToken cancellationToken)
    {
        PasswordResets.Enqueue(new(user.Email!, user.Id, token));
        return Task.CompletedTask;
    }

    public Confirmation For(string email) => Confirmations.Last(c => c.Email == email);
}

/// <summary>Rejects users whose e-mail starts with "reject-", to make user creation fail after the tenant is inserted.</summary>
public sealed class RejectMarkedUsers : IUserValidator<AppUser>
{
    public Task<IdentityResult> ValidateAsync(UserManager<AppUser> manager, AppUser user) =>
        Task.FromResult(user.Email?.StartsWith("reject-", StringComparison.Ordinal) == true
            ? IdentityResult.Failed(new IdentityError { Code = "Rejected", Description = "Rejected by the test." })
            : IdentityResult.Success);
}

/// <summary>The API with captured account e-mails, a failing-user hook and high rate limits.</summary>
public sealed class CrmApiSignupFactory : CrmApiFactory
{
    public CapturingAccountEmailSender Emails { get; } = new();

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Signup__PerHourPerIp"] = "1000",
        ["Authentication__AuthRequestsPerMinute"] = "1000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IAccountEmailSender>(Emails);
            services.AddScoped<IUserValidator<AppUser>, RejectMarkedUsers>();
        });
}

/// <summary>The API allowing 2 sign-ups per hour.</summary>
public sealed class CrmApiLowSignupLimitFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Signup__PerHourPerIp"] = "2",
    };
}

/// <summary>
/// Batch 10: POST /api/auth/signup and /confirm-email. Each test signs up its own workspace (slug "t-…") and, at the
/// end, deletes the owner and suspends the workspace, so leftovers in MyCrmTest are never active.
/// </summary>
public sealed class SignupTests : IClassFixture<CrmApiSignupFactory>
{
    private const string Password = "Signup-test-Passw0rd!";

    private readonly CrmApiSignupFactory _api;
    private readonly HttpClient _client;

    public SignupTests(CrmApiSignupFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task Signup_creates_a_pending_workspace_and_its_admin_owner()
    {
        var (email, slug) = NewNames();
        try
        {
            using var response = await Signup(email, slug);
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            Assert.Equal("PendingVerification", (await Json(response)).RootElement.GetProperty("status").GetString());

            var mail = _api.Emails.For(email);
            var tenant = await Tenant(mail.TenantId);
            Assert.Equal(slug, tenant.Slug);
            Assert.Equal(TenantStatus.PendingVerification, tenant.Status);
            Assert.Equal("trial", tenant.Plan);

            await _api.WithServices(async sp =>
            {
                var users = sp.GetRequiredService<UserManager<AppUser>>();
                var owner = (await users.FindByEmailAsync(email))!;
                Assert.Equal(mail.UserId, owner.Id);
                Assert.Equal(mail.TenantId, owner.TenantId);
                Assert.Equal(UserType.InternalStaff, owner.UserType);
                Assert.False(owner.EmailConfirmed);
                Assert.True(await users.IsInRoleAsync(owner, SignupService.AdminRole));
                return 0;
            });
        }
        finally
        {
            await CleanUp(email);
        }
    }

    [Fact]
    public async Task In_Development_the_202_carries_the_confirmation_and_it_activates_the_workspace()
    {
        var (email, slug) = NewNames();
        try
        {
            using var response = await Signup(email, slug);
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            var dev = (await Json(response)).RootElement.GetProperty("devConfirmation");
            var mail = _api.Emails.For(email);
            Assert.Equal(mail.UserId, dev.GetProperty("userId").GetString());
            Assert.Equal(mail.Token, dev.GetProperty("token").GetString());

            using var confirm = await Confirm(dev.GetProperty("userId").GetString()!, dev.GetProperty("token").GetString()!);
            Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
            Assert.Equal(TenantStatus.Active, (await Tenant(mail.TenantId)).Status);
            using var login = await Login(email);
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        }
        finally
        {
            await CleanUp(email);
        }
    }

    [Fact]
    public async Task Signup_seeds_that_workspace_only()
    {
        var devAccounts = await _api.WithDb(CrmApiFactory.DevTenant, db => db.Set<CRM.Models.Account>().CountAsync());
        var (email, slug) = NewNames();
        try
        {
            await Signup(email, slug);
            var tenantId = _api.Emails.For(email).TenantId;
            var (states, accountTypes, leadStates) = await _api.WithDb(tenantId, async db => (
                await db.Set<CRM.OpportunityState.Models.OpportunityState>().CountAsync(),
                await db.Set<CRM.Models.AccountType>().CountAsync(),
                await db.Set<CRM.Models.LeadState>().CountAsync()));
            Assert.Equal(4, states);
            Assert.True(accountTypes > 0 && leadStates > 0);
            Assert.Equal(devAccounts, await _api.WithDb(CrmApiFactory.DevTenant, db => db.Set<CRM.Models.Account>().CountAsync()));
        }
        finally
        {
            await CleanUp(email);
        }
    }

    [Fact]
    public async Task A_pending_workspace_is_refused_until_its_owner_confirms_then_works()
    {
        var (email, slug) = NewNames();
        try
        {
            await Signup(email, slug);
            var mail = _api.Emails.For(email);

            using (var early = await Login(email))
            {
                Assert.Equal(HttpStatusCode.Forbidden, early.StatusCode);
                Assert.Equal("TenantInactive", await Title(early));
            }
            using (var api = await Accounts(mail.TenantId, _api.Token(tenantId: mail.TenantId, userId: mail.UserId, roles: "CRM.Admin")))
            {
                Assert.Equal(HttpStatusCode.Forbidden, api.StatusCode);
                Assert.Equal("TenantInactive", await Title(api));
            }

            using (var confirm = await Confirm(mail.UserId, mail.Token))
            {
                Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
                using var body = await Json(confirm);
                Assert.Equal("Active", body.RootElement.GetProperty("status").GetString());
                Assert.Equal(mail.TenantId, body.RootElement.GetProperty("tenantId").GetString());
            }
            Assert.Equal(TenantStatus.Active, (await Tenant(mail.TenantId)).Status);

            // The owner signs in, and their token reaches their own workspace's data.
            using var login = await Login(email);
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
            var access = (await Json(login)).RootElement.GetProperty("accessToken").GetString()!;
            using var accounts = await Accounts(mail.TenantId, access);
            Assert.Equal(HttpStatusCode.OK, accounts.StatusCode);
            var seededAccounts = await _api.WithDb(mail.TenantId, db => db.Set<CRM.Models.Account>().CountAsync());
            Assert.Equal(seededAccounts, (await Json(accounts)).RootElement.GetProperty("pageInfo").GetProperty("totalItems").GetInt32());

            // The owner has a CRM profile in their workspace; confirming again changes nothing.
            Assert.Equal(1, await _api.WithDb(mail.TenantId, db => db.Set<CRM.UserManagement.Models.UserManagement>().CountAsync(u => u.UserId == mail.UserId)));
            using var again = await Confirm(mail.UserId, mail.Token);
            Assert.Equal(HttpStatusCode.OK, again.StatusCode);
            Assert.Equal(1, await _api.WithDb(mail.TenantId, db => db.Set<CRM.UserManagement.Models.UserManagement>().CountAsync(u => u.UserId == mail.UserId)));
        }
        finally
        {
            await CleanUp(email);
        }
    }

    [Fact]
    public async Task A_wrong_token_or_user_does_not_confirm()
    {
        var (email, slug) = NewNames();
        try
        {
            await Signup(email, slug);
            var mail = _api.Emails.For(email);

            foreach (var (userId, token) in new[] { (mail.UserId, "not-the-token"), (Guid.NewGuid().ToString(), mail.Token), (mail.UserId, "") })
            {
                using var response = await Confirm(userId, token);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
                Assert.Equal("InvalidConfirmation", await Title(response));
            }
            Assert.Equal(TenantStatus.PendingVerification, (await Tenant(mail.TenantId)).Status);
        }
        finally
        {
            await CleanUp(email);
        }
    }

    [Fact]
    public async Task Invalid_input_is_a_400_and_creates_nothing()
    {
        var tenantsBefore = await TenantCount();
        using (var empty = await _client.PostAsJsonAsync("/api/auth/signup", new { }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
            var errors = (await Json(empty)).RootElement.GetProperty("errors");
            foreach (var field in new[] { "companyName", "email", "password" })
            {
                Assert.True(errors.TryGetProperty(field, out _), $"no error for {field}");
            }
        }
        foreach (var (slug, password, field) in new[]
        {
            ("t-ok-slug", "short", "password"),             // password policy
            ("t-ok-slug", "alllowercase-no-digits", "password"),
            ("ab", Password, "slug"),                       // too short
            ("-bad-", Password, "slug"),
            ("Has Spaces", Password, "slug"),
            ("api", Password, "slug"),                      // reserved
        })
        {
            using var response = await Signup($"t-{Guid.NewGuid():N}@example.com", slug, password);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.True((await Json(response)).RootElement.GetProperty("errors").TryGetProperty(field, out _), $"{slug}/{password}: no {field} error");
        }
        Assert.Equal(tenantsBefore, await TenantCount());
    }

    [Fact]
    public async Task A_taken_slug_is_409_and_a_derived_slug_gets_a_number()
    {
        var (first, slug) = NewNames();
        var (second, _) = NewNames();
        var (third, _) = NewNames();
        try
        {
            Assert.Equal(HttpStatusCode.Accepted, (await Signup(first, slug)).StatusCode);
            using var taken = await Signup(second, slug);
            Assert.Equal(HttpStatusCode.Conflict, taken.StatusCode);
            Assert.Equal("SlugTaken", await Title(taken));
            Assert.Null(await FindUser(second));

            // No slug given: the company name's slug, numbered when taken.
            using var derived = await _client.PostAsJsonAsync("/api/auth/signup", new { companyName = slug, email = third, password = Password });
            Assert.Equal(HttpStatusCode.Accepted, derived.StatusCode);
            Assert.Equal($"{slug}-2", _api.Emails.For(third).Slug);
        }
        finally
        {
            await CleanUp(first);
            await CleanUp(third);
        }
    }

    [Fact]
    public async Task An_address_that_has_an_account_gets_the_same_answer_and_nothing_is_created()
    {
        var (email, slug) = NewNames();
        try
        {
            using var first = await Signup(email, slug);
            var tenantsAfterFirst = await TenantCount();

            using var second = await Signup(email, NewNames().Slug);
            Assert.Equal(first.StatusCode, second.StatusCode);
            // The same answer, apart from Development's confirmation, which only a new workspace gets (and which no
            // other environment sends: ProductionReadinessTests).
            var firstBody = (await Json(first)).RootElement;
            var secondBody = (await Json(second)).RootElement;
            Assert.True(firstBody.TryGetProperty("devConfirmation", out _));
            Assert.False(secondBody.TryGetProperty("devConfirmation", out _));
            Assert.Equal(firstBody.GetProperty("status").GetString(), secondBody.GetProperty("status").GetString());
            Assert.Equal(firstBody.GetProperty("message").GetString(), secondBody.GetProperty("message").GetString());
            Assert.Equal(new[] { "message", "status" }, secondBody.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
            Assert.Equal(tenantsAfterFirst, await TenantCount());
            Assert.Contains(email, _api.Emails.ExistingAccountNotices);
        }
        finally
        {
            await CleanUp(email);
        }
    }

    [Fact]
    public async Task When_the_owner_cannot_be_created_the_workspace_is_rolled_back()
    {
        var email = $"reject-{Guid.NewGuid():N}@example.com";
        var slug = NewNames().Slug;
        using var response = await Signup(email, slug);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.True((await Json(response)).RootElement.GetProperty("errors").TryGetProperty("account", out _));
        Assert.False(await _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<TenantRecord>().AnyAsync(t => t.Slug == slug)));
        Assert.Null(await FindUser(email));
    }

    [Fact]
    public async Task Startup_seeds_only_the_Development_seed_tenants()
    {
        var startup = await _api.Services.GetRequiredService<IStartupSeedTenants>().GetAsync();
        Assert.Equal(new[] { CrmApiFactory.DevTenant, CrmApiFactory.SecondDevTenant }.OrderBy(x => x), startup.OrderBy(x => x));

        var production = new DevStartupSeedTenants(_api.Services.GetRequiredService<IOptions<TenantOptions>>(),
            _api.Services.GetRequiredService<ITenantRegistry>(), new HostingEnvironment { EnvironmentName = Environments.Production });
        Assert.Empty(await production.GetAsync());
    }

    [Fact]
    public async Task The_ensure_reference_data_job_seeds_every_active_tenant()
    {
        var active = await _api.Services.GetRequiredService<ITenantRegistry>().GetActiveAsync();
        var done = await _api.WithServices(sp => sp.GetRequiredService<TenantReferenceDataJob>().EnsureAllAsync());
        Assert.Equal(active.Count, done);
    }

    // ---- helpers ----

    private static (string Email, string Slug) NewNames()
    {
        var id = Guid.NewGuid().ToString("N")[..12];
        return ($"signup-{id}@example.com", $"t-{id}");
    }

    private Task<HttpResponseMessage> Signup(string email, string? slug, string password = Password) =>
        _client.PostAsJsonAsync("/api/auth/signup", new { companyName = $"Test {slug}", slug, email, password, displayName = "Test Owner" });

    private Task<HttpResponseMessage> Confirm(string userId, string token) =>
        _client.PostAsJsonAsync("/api/auth/confirm-email", new { userId, token });

    private Task<HttpResponseMessage> Login(string email) =>
        _client.PostAsJsonAsync("/api/auth/login", new { email, password = Password });

    private async Task<HttpResponseMessage> Accounts(string tenantId, string token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{tenantId}/CRM/Accounts/v1/page")
        {
            Content = JsonContent.Create(new { pageIndex = 1, pageSize = 1 }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private Task<TenantRecord> Tenant(string tenantId) =>
        _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<TenantRecord>()
            .AsNoTracking().SingleAsync(t => t.Id == Guid.Parse(tenantId)));

    private Task<int> TenantCount() =>
        _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<TenantRecord>().CountAsync());

    private Task<AppUser?> FindUser(string email) =>
        _api.WithServices(sp => sp.GetRequiredService<UserManager<AppUser>>().FindByEmailAsync(email));

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();

    /// <summary>Deletes the owner (and so their refresh tokens) and suspends their workspace.</summary>
    private Task CleanUp(string email) =>
        _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            if (await users.FindByEmailAsync(email) is not { } user)
            {
                return 0;
            }
            await sp.GetRequiredService<TenantDirectory>().SetStatusAsync(user.TenantId, TenantStatus.Suspended);
            await users.DeleteAsync(user);
            return 1;
        });
}

public sealed class SignupRateLimitTests : IClassFixture<CrmApiLowSignupLimitFactory>
{
    private readonly HttpClient _client;

    public SignupRateLimitTests(CrmApiLowSignupLimitFactory api) => _client = api.CreateClient();

    [Fact]
    public async Task The_third_signup_in_an_hour_gets_429()
    {
        for (var i = 0; i < 2; i++)
        {
            using var allowed = await _client.PostAsJsonAsync("/api/auth/signup", new { }); // invalid, but counted
            Assert.Equal(HttpStatusCode.BadRequest, allowed.StatusCode);
        }
        using var limited = await _client.PostAsJsonAsync("/api/auth/signup", new { });
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.NotNull(limited.Headers.RetryAfter);
    }
}
