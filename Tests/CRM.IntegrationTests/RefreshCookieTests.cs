using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Auth;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Net.Http.Headers;

namespace MyCrm.IntegrationTests;

/// <summary>The sign-in API with RefreshCookieSecure on, as outside Development.</summary>
public sealed class CrmApiSecureCookieFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["DevAuth__UserPassword"] = CrmApiSignInFactory.DevPassword,
        ["Authentication__AuthRequestsPerMinute"] = "1000",
        ["Authentication__RefreshCookieSecure"] = "true",
    };
}

/// <summary>
/// Phase 4b: the opt-in refresh cookie (X-Auth-Transport: cookie → mycrm_rt). The client handles no cookies itself:
/// each test reads Set-Cookie and sends Cookie by hand, so what the server sets and reads is explicit.
/// </summary>
public sealed class RefreshCookieTests : IClassFixture<CrmApiSignInFactory>
{
    private const string Cookie = SignInEndpoints.RefreshCookieName;
    private const string Manager = "manager@example.com";

    private readonly CrmApiSignInFactory _api;
    private readonly HttpClient _client;

    public RefreshCookieTests(CrmApiSignInFactory api)
    {
        _api = api;
        _client = api.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });
    }

    [Fact]
    public async Task Cookie_login_sets_an_HttpOnly_Strict_cookie_for_the_auth_path_and_leaves_the_token_out_of_the_body()
    {
        using var login = await Login(cookieTransport: true);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Contains("no-store", login.Headers.CacheControl?.ToString());

        var cookie = RefreshCookieOf(login);
        Assert.NotNull(cookie);
        Assert.False(string.IsNullOrEmpty(cookie!.Value.ToString()));
        Assert.True(cookie.HttpOnly);
        Assert.Equal(SameSiteMode.Strict, cookie.SameSite);
        Assert.Equal("/api/auth", cookie.Path.ToString());
        Assert.False(cookie.Secure); // Development: RefreshCookieSecure is false
        Assert.True(cookie.Expires > DateTimeOffset.UtcNow.AddDays(13));

        using var json = await Json(login);
        Assert.False(json.RootElement.TryGetProperty("refreshToken", out _));
        Assert.False(string.IsNullOrEmpty(json.RootElement.GetProperty("accessToken").GetString()));
        Assert.Equal(CrmApiFactory.ManagerId, json.RootElement.GetProperty("userId").GetString());
        Assert.True(json.RootElement.GetProperty("refreshTokenExpiresAtUtc").GetDateTime() > DateTime.UtcNow.AddDays(13));

        // Only the hash of the cookie's token is stored, as in body transport.
        var hash = SignInService.Hash(cookie.Value.ToString());
        Assert.True(await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().RefreshTokens.AnyAsync(t => t.TokenHash == hash)));
    }

    [Fact]
    public async Task Cookie_refresh_rotates_the_cookie_with_no_body_at_all()
    {
        var first = await LoginCookie();

        using var refresh = await Post("refresh", body: null, cookieTransport: true, cookie: first);
        Assert.Equal(HttpStatusCode.OK, refresh.StatusCode);
        var second = RefreshCookieOf(refresh)?.Value.ToString();
        Assert.False(string.IsNullOrEmpty(second));
        Assert.NotEqual(first, second);
        using var json = await Json(refresh);
        Assert.False(json.RootElement.TryGetProperty("refreshToken", out _));
        Assert.False(string.IsNullOrEmpty(json.RootElement.GetProperty("accessToken").GetString()));

        using var again = await Post("refresh", body: null, cookieTransport: true, cookie: second);
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
    }

    [Fact]
    public async Task A_rotated_cookie_coming_back_ends_the_session_and_clears_the_cookie()
    {
        var first = await LoginCookie();
        using var refresh = await Post("refresh", body: null, cookieTransport: true, cookie: first);
        var second = RefreshCookieOf(refresh)!.Value.ToString();

        using var reused = await Post("refresh", body: null, cookieTransport: true, cookie: first);
        Assert.Equal(HttpStatusCode.Unauthorized, reused.StatusCode);
        Assert.Equal("InvalidRefreshToken", await Title(reused));
        AssertCleared(reused);

        // The whole sign-in is over: the current cookie stops working too.
        using var current = await Post("refresh", body: null, cookieTransport: true, cookie: second);
        Assert.Equal(HttpStatusCode.Unauthorized, current.StatusCode);
        var revoked = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().RefreshTokens
            .Where(t => t.TokenHash == SignInService.Hash(second)).Select(t => t.RevokedReason).SingleAsync());
        Assert.Equal(RefreshTokenRevokeReasons.ReuseDetected, revoked);
    }

    [Fact]
    public async Task Cookie_logout_ends_the_session_and_clears_the_cookie()
    {
        var token = await LoginCookie();

        using var logout = await Post("logout", body: null, cookieTransport: true, cookie: token);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        AssertCleared(logout);

        using var after = await Post("refresh", body: null, cookieTransport: true, cookie: token);
        Assert.Equal(HttpStatusCode.Unauthorized, after.StatusCode);
    }

    [Fact]
    public async Task Without_the_header_the_cookie_is_ignored_and_no_cookie_is_set()
    {
        var cookieToken = await LoginCookie();

        // Refresh and logout with only the cookie: no token, so 401 / a no-op logout, and nothing about cookies.
        using (var refresh = await Post("refresh", body: null, cookieTransport: false, cookie: cookieToken))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, refresh.StatusCode);
            Assert.False(refresh.Headers.Contains(HeaderNames.SetCookie));
        }
        using (var logout = await Post("logout", body: null, cookieTransport: false, cookie: cookieToken))
        {
            Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
            Assert.False(logout.Headers.Contains(HeaderNames.SetCookie));
        }

        // That logout did not touch the cookie's sign-in.
        using var stillValid = await Post("refresh", body: null, cookieTransport: true, cookie: cookieToken);
        Assert.Equal(HttpStatusCode.OK, stillValid.StatusCode);
    }

    [Fact]
    public async Task Body_transport_is_unchanged()
    {
        using var login = await Login(cookieTransport: false);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.False(login.Headers.Contains(HeaderNames.SetCookie));
        var refreshToken = (await Json(login)).RootElement.GetProperty("refreshToken").GetString()!;

        using var refresh = await Post("refresh", new { refreshToken }, cookieTransport: false);
        Assert.Equal(HttpStatusCode.OK, refresh.StatusCode);
        Assert.False(refresh.Headers.Contains(HeaderNames.SetCookie));
        var next = (await Json(refresh)).RootElement.GetProperty("refreshToken").GetString()!;
        Assert.NotEqual(refreshToken, next);

        using var reused = await Post("refresh", new { refreshToken }, cookieTransport: false);
        Assert.Equal(HttpStatusCode.Unauthorized, reused.StatusCode);
        Assert.False(reused.Headers.Contains(HeaderNames.SetCookie));

        using var logout = await Post("logout", new { refreshToken = next }, cookieTransport: false);
        Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.False(logout.Headers.Contains(HeaderNames.SetCookie));
    }

    [Fact]
    public async Task Cookie_transport_takes_a_body_token_when_there_is_no_cookie_and_moves_it_into_the_cookie()
    {
        using var login = await Login(cookieTransport: false);
        var stored = (await Json(login)).RootElement.GetProperty("refreshToken").GetString()!;

        using var moved = await Post("refresh", new { refreshToken = stored }, cookieTransport: true);
        Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
        Assert.False(string.IsNullOrEmpty(RefreshCookieOf(moved)?.Value.ToString()));
        using var json = await Json(moved);
        Assert.False(json.RootElement.TryGetProperty("refreshToken", out _));

        // With a cookie present, the cookie is the one used.
        var cookie = RefreshCookieOf(moved)!.Value.ToString();
        using var both = await Post("refresh", new { refreshToken = "not-the-cookie" }, cookieTransport: true, cookie: cookie);
        Assert.Equal(HttpStatusCode.OK, both.StatusCode);
    }

    [Fact]
    public async Task A_failed_cookie_login_leaves_any_existing_cookie_alone()
    {
        // An unknown address (a wrong password would count towards locking a shared dev user).
        using var failed = await Post("login", new { email = $"nobody-{Guid.NewGuid():N}@example.com", password = "wrong-password-123" }, cookieTransport: true);
        Assert.Equal(HttpStatusCode.Unauthorized, failed.StatusCode);
        Assert.False(failed.Headers.Contains(HeaderNames.SetCookie));
    }

    [Theory]
    [InlineData("http://localhost:4236")]
    [InlineData("http://localhost:4200")]
    [InlineData("http://localhost:3000")]
    public async Task The_configured_origins_may_send_credentials_and_the_transport_header(string origin)
    {
        using var preflight = await Preflight(origin);
        Assert.Equal(origin, preflight.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Equal("true", preflight.Headers.GetValues("Access-Control-Allow-Credentials").Single());
        Assert.Contains("x-auth-transport", string.Join(",", preflight.Headers.GetValues("Access-Control-Allow-Headers")), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Other_origins_get_no_CORS_grant()
    {
        using var preflight = await Preflight("https://evil.example");
        Assert.False(preflight.Headers.Contains("Access-Control-Allow-Origin"));
        Assert.False(preflight.Headers.Contains("Access-Control-Allow-Credentials"));
    }

    // ---- helpers ----

    private Task<HttpResponseMessage> Login(bool cookieTransport) =>
        Post("login", new { email = Manager, password = CrmApiSignInFactory.DevPassword }, cookieTransport);

    private async Task<string> LoginCookie()
    {
        using var login = await Login(cookieTransport: true);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return RefreshCookieOf(login)!.Value.ToString();
    }

    private async Task<HttpResponseMessage> Post(string path, object? body, bool cookieTransport, string? cookie = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/auth/{path}");
        if (body is not null) request.Content = JsonContent.Create(body);
        if (cookieTransport) request.Headers.Add(SignInEndpoints.TransportHeader, "cookie");
        if (cookie is not null) request.Headers.Add(HeaderNames.Cookie, $"{Cookie}={cookie}");
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Preflight(string origin)
    {
        using var request = new HttpRequestMessage(HttpMethod.Options, "/api/auth/refresh");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type,x-auth-transport");
        return await _client.SendAsync(request);
    }

    internal static SetCookieHeaderValue? RefreshCookieOf(HttpResponseMessage response) =>
        response.Headers.TryGetValues(HeaderNames.SetCookie, out var values)
            ? SetCookieHeaderValue.ParseList(values.ToList()).LastOrDefault(c => c.Name == Cookie)
            : null;

    private static void AssertCleared(HttpResponseMessage response)
    {
        var cleared = RefreshCookieOf(response);
        Assert.NotNull(cleared);
        Assert.Equal(string.Empty, cleared!.Value.ToString());
        Assert.True(cleared.Expires < DateTimeOffset.UtcNow);
        Assert.Equal("/api/auth", cleared.Path.ToString());
    }

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();
}

/// <summary>Outside a plain-HTTP Development run the cookie is Secure.</summary>
public sealed class SecureRefreshCookieTests : IClassFixture<CrmApiSecureCookieFactory>
{
    private readonly HttpClient _client;

    public SecureRefreshCookieTests(CrmApiSecureCookieFactory api) =>
        _client = api.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });

    [Fact]
    public async Task With_RefreshCookieSecure_the_cookie_is_Secure()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/login")
        {
            Content = JsonContent.Create(new { email = "manager@example.com", password = CrmApiSignInFactory.DevPassword }),
        };
        request.Headers.Add(SignInEndpoints.TransportHeader, "cookie");
        using var login = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var cookie = RefreshCookieTests.RefreshCookieOf(login);
        Assert.NotNull(cookie);
        Assert.True(cookie!.Secure);
        Assert.True(cookie.HttpOnly);
        Assert.Equal(SameSiteMode.Strict, cookie.SameSite);
    }
}
