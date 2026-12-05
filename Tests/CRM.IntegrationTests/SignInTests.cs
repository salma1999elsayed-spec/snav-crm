using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Auth;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;

namespace MyCrm.IntegrationTests;

/// <summary>The API with a dev password for the dev users and a rate limit high enough for a whole test class.</summary>
public sealed class CrmApiSignInFactory : CrmApiFactory
{
    public const string DevPassword = "test-only-Dev-password-1";

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["DevAuth__UserPassword"] = DevPassword,
        ["Authentication__AuthRequestsPerMinute"] = "1000",
    };
}

/// <summary>The API with a rate limit of 3 sign-in requests per minute.</summary>
public sealed class CrmApiLowRateLimitFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Authentication__AuthRequestsPerMinute"] = "3",
    };
}

/// <summary>
/// POST /api/auth/login, /refresh and /logout: password sign-in, lockout, refresh-token rotation with reuse detection,
/// sign-out, tenant check. Users other than the dev users are created per test and deleted afterwards.
/// </summary>
public sealed class SignInTests : IClassFixture<CrmApiSignInFactory>
{
    private readonly CrmApiSignInFactory _api;
    private readonly HttpClient _client;

    public SignInTests(CrmApiSignInFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task A_dev_user_signs_in_and_the_access_token_reaches_the_api()
    {
        using var response = await Login("manager@example.com", CrmApiSignInFactory.DevPassword);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
        var tokens = await Tokens(response);

        Assert.Equal("Bearer", tokens.TokenType);
        Assert.Equal(CrmApiFactory.ManagerId, tokens.UserId);
        Assert.Equal(CrmApiFactory.DevTenant, tokens.TenantId);
        Assert.True(tokens.ExpiresAtUtc <= DateTime.UtcNow.AddMinutes(16));
        Assert.True(tokens.RefreshTokenExpiresAtUtc > DateTime.UtcNow.AddDays(13));

        var claims = new JsonWebTokenHandler().ReadJsonWebToken(tokens.AccessToken);
        Assert.Equal(CrmApiFactory.ManagerId, claims.Subject);
        Assert.Equal(CrmApiFactory.DevTenant, claims.GetClaim("tid").Value);
        Assert.Equal("InternalStaff", claims.GetClaim("utype").Value);

        using var leads = new HttpRequestMessage(HttpMethod.Post, $"/api/{CrmApiFactory.DevTenant}/CRM/Leads/v1/page")
        {
            Content = JsonContent.Create(new { pageIndex = 1, pageSize = 1 }),
        };
        leads.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(leads)).StatusCode);

        // Only the hash is stored.
        var hash = SignInService.Hash(tokens.RefreshToken);
        var stored = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().RefreshTokens
            .Where(t => t.UserId == CrmApiFactory.ManagerId).Select(t => t.TokenHash).ToListAsync());
        Assert.Contains(hash, stored);
        Assert.DoesNotContain(tokens.RefreshToken, stored);
    }

    [Fact]
    public async Task Wrong_password_and_unknown_email_get_the_same_401()
    {
        using var wrong = await Login("manager@example.com", "not-the-password-at-all");
        using var unknown = await Login($"nobody-{Guid.NewGuid():N}@example.com", "whatever-password-1");

        foreach (var response in new[] { wrong, unknown })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("InvalidCredentials", await Title(response));
        }
        await _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            await users.ResetAccessFailedCountAsync((await users.FindByIdAsync(CrmApiFactory.ManagerId))!);
            return 0;
        });
    }

    [Fact]
    public async Task Missing_email_or_password_is_a_400()
    {
        using var response = await _client.PostAsJsonAsync("/api/auth/login", new { email = "manager@example.com" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("password", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Five_wrong_passwords_lock_the_account_even_for_the_right_one()
    {
        var (email, password) = await CreateUser();
        try
        {
            for (var i = 0; i < 5; i++)
            {
                using var wrong = await Login(email, "wrong-password-" + i);
                Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
            }
            using var locked = await Login(email, password);
            Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);
            Assert.Equal("InvalidCredentials", await Title(locked));
        }
        finally
        {
            await DeleteUser(email);
        }
    }

    [Fact]
    public async Task Refresh_rotates_the_token_and_reusing_an_old_one_ends_the_session()
    {
        var first = await Tokens(await Login("rep@example.com", CrmApiSignInFactory.DevPassword));

        using var refreshed = await Refresh(first.RefreshToken);
        Assert.Equal(HttpStatusCode.OK, refreshed.StatusCode);
        var second = await Tokens(refreshed);
        Assert.NotEqual(first.RefreshToken, second.RefreshToken);
        Assert.Equal(CrmApiFactory.RepId, second.UserId);

        // The rotated token comes back (stolen copy): refused, and the newer token dies with the session.
        using var reused = await Refresh(first.RefreshToken);
        Assert.Equal(HttpStatusCode.Unauthorized, reused.StatusCode);
        Assert.Equal("InvalidRefreshToken", await Title(reused));
        using var afterReuse = await Refresh(second.RefreshToken);
        Assert.Equal(HttpStatusCode.Unauthorized, afterReuse.StatusCode);

        var reasons = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().RefreshTokens
            .Where(t => t.TokenHash == SignInService.Hash(first.RefreshToken) || t.TokenHash == SignInService.Hash(second.RefreshToken))
            .Select(t => t.RevokedReason).ToListAsync());
        Assert.Equal(new[] { "ReuseDetected", "Rotated" }, reasons.OrderBy(r => r).ToArray());
    }

    [Fact]
    public async Task Logout_ends_the_session_and_unknown_tokens_get_the_same_204()
    {
        var tokens = await Tokens(await Login("rep@example.com", CrmApiSignInFactory.DevPassword));

        using var logout = await _client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = tokens.RefreshToken });
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        using var refresh = await Refresh(tokens.RefreshToken);
        Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);

        using var unknown = await _client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = "not-a-token" });
        Assert.Equal(HttpStatusCode.NoContent, unknown.StatusCode);
    }

    [Fact]
    public async Task An_expired_or_garbage_refresh_token_is_refused()
    {
        var tokens = await Tokens(await Login("rep@example.com", CrmApiSignInFactory.DevPassword));
        await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().RefreshTokens
            .Where(t => t.TokenHash == SignInService.Hash(tokens.RefreshToken))
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.ExpiresAt, DateTime.UtcNow.AddMinutes(-1))));

        using var expired = await Refresh(tokens.RefreshToken);
        Assert.Equal(HttpStatusCode.Unauthorized, expired.StatusCode);
        using var garbage = await Refresh(new string('x', 500));
        Assert.Equal(HttpStatusCode.Unauthorized, garbage.StatusCode);
        using var empty = await _client.PostAsJsonAsync("/api/auth/refresh", new { });
        Assert.Equal(HttpStatusCode.Unauthorized, empty.StatusCode);
    }

    [Fact]
    public async Task Refresh_picks_up_role_changes()
    {
        var (email, password) = await CreateUser();
        try
        {
            var before = await Tokens(await Login(email, password));
            Assert.False(new JsonWebTokenHandler().ReadJsonWebToken(before.AccessToken).TryGetClaim("role", out _));

            await _api.WithServices(async sp =>
            {
                var roles = sp.GetRequiredService<RoleManager<IdentityRole>>();
                if (!await roles.RoleExistsAsync("CRM.Admin"))
                {
                    await roles.CreateAsync(new IdentityRole("CRM.Admin"));
                }
                var users = sp.GetRequiredService<UserManager<AppUser>>();
                return await users.AddToRoleAsync((await users.FindByEmailAsync(email))!, "CRM.Admin");
            });

            var after = await Tokens(await Refresh(before.RefreshToken));
            Assert.Equal("CRM.Admin", new JsonWebTokenHandler().ReadJsonWebToken(after.AccessToken).GetClaim("role").Value);
        }
        finally
        {
            await DeleteUser(email);
        }
    }

    [Fact]
    public async Task A_user_of_an_unknown_tenant_cannot_sign_in()
    {
        var (email, password) = await CreateUser(CrmApiFactory.OtherTenant);
        try
        {
            using var response = await Login(email, password);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.Equal("TenantInactive", await Title(response));
        }
        finally
        {
            await DeleteUser(email);
        }
    }

    // ---- helpers ----

    private sealed record TokenPair(string AccessToken, string TokenType, DateTime ExpiresAtUtc, string RefreshToken,
        DateTime RefreshTokenExpiresAtUtc, string UserId, string TenantId, string UserType);

    private Task<HttpResponseMessage> Login(string email, string password) =>
        _client.PostAsJsonAsync("/api/auth/login", new { email, password });

    private Task<HttpResponseMessage> Refresh(string refreshToken) =>
        _client.PostAsJsonAsync("/api/auth/refresh", new { refreshToken });

    private static async Task<TokenPair> Tokens(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TokenPair>(new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
    }

    private static async Task<string?> Title(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("title").GetString();
    }

    private Task<(string Email, string Password)> CreateUser(string tenantId = CrmApiFactory.DevTenant) =>
        _api.WithServices(async sp =>
        {
            var email = $"signin-test-{Guid.NewGuid():N}@example.com";
            var password = $"Pw-{Guid.NewGuid():N}";
            var result = await sp.GetRequiredService<UserManager<AppUser>>().CreateAsync(new AppUser
            {
                UserName = email,
                Email = email,
                EmailConfirmed = true,
                TenantId = tenantId,
                UserType = UserType.InternalStaff,
            }, password);
            Assert.True(result.Succeeded, string.Join("; ", result.Errors.Select(e => e.Description)));
            return (email, password);
        });

    private Task DeleteUser(string email) =>
        _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            if (await users.FindByEmailAsync(email) is { } user)
            {
                await users.DeleteAsync(user); // its refresh tokens go with it (cascade)
            }
            return 0;
        });
}

public sealed class SignInRateLimitTests : IClassFixture<CrmApiLowRateLimitFactory>
{
    private readonly HttpClient _client;

    public SignInRateLimitTests(CrmApiLowRateLimitFactory api) => _client = api.CreateClient();

    [Fact]
    public async Task The_fourth_sign_in_request_in_a_minute_gets_429()
    {
        for (var i = 0; i < 3; i++)
        {
            using var allowed = await _client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = "x" });
            Assert.Equal(HttpStatusCode.NoContent, allowed.StatusCode);
        }
        using var limited = await _client.PostAsJsonAsync("/api/auth/login", new { email = "manager@example.com", password = "x" });
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.NotNull(limited.Headers.RetryAfter);
        Assert.Contains("TooManyRequests", await limited.Content.ReadAsStringAsync());
    }
}
