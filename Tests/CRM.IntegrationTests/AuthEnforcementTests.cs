using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Batch 5 of the Phase 2 design: every endpoint requires a signed-in InternalStaff user; the tenant in the URL must be
/// the token's; only the dev token endpoint, Swagger and the local Hangfire dashboard are open.
/// </summary>
public sealed class AuthEnforcementTests : IClassFixture<CrmApiFactory>
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private static readonly string AccountsPage = $"/api/{Tenant}/CRM/Accounts/v1/page";
    private static readonly string Industries = $"/api/{Tenant}/CRM/GetAllIndustry/v1";

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public AuthEnforcementTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    // ---- 401: no token, or a token that does not validate ----

    [Theory]
    [InlineData("POST")]
    [InlineData("GET")]
    public async Task No_token_is_401_with_a_bearer_challenge(string method)
    {
        using var response = method == "GET" ? await _client.GetAsync(Industries) : await PostPage(AccountsPage, token: null);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Contains(response.Headers.WwwAuthenticate, h => h.Scheme == "Bearer");
        Assert.Equal("Unauthorized", await Title(response));
    }

    [Fact]
    public async Task Malformed_token_is_401()
    {
        using var response = await PostPage(AccountsPage, "not-a-jwt");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Token_with_a_wrong_signature_is_401()
    {
        var token = _api.Token();
        var parts = token.Split('.');
        var tampered = $"{parts[0]}.{parts[1]}.{new string('A', parts[2].Length)}";

        using var response = await PostPage(AccountsPage, tampered);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Expired_token_is_401()
    {
        var expired = _api.HandMadeToken(StaffClaims(Tenant), expires: DateTime.UtcNow.AddMinutes(-5));

        using var response = await PostPage(AccountsPage, expired);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task No_token_with_an_unknown_tenant_is_401_before_the_tenant_check()
    {
        using var response = await PostPage($"/api/{CrmApiFactory.OtherTenant}/CRM/Accounts/v1/page", token: null);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // ---- 200: a valid staff token for the URL's tenant ----

    [Fact]
    public async Task Valid_staff_token_is_200()
    {
        using var response = await PostPage(AccountsPage, _api.Token());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.True(body.RootElement.TryGetProperty("pageInfo", out _));
    }

    [Fact]
    public async Task Tenant_comparison_ignores_case()
    {
        using var response = await PostPage($"/api/{Tenant.ToUpperInvariant()}/CRM/Accounts/v1/page", _api.Token());
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Token_from_the_dev_token_endpoint_is_accepted()
    {
        using var issued = await _client.PostAsync("/api/dev/token", Json("""{"user":"rep"}"""));
        Assert.Equal(HttpStatusCode.OK, issued.StatusCode);
        using var body = JsonDocument.Parse(await issued.Content.ReadAsStringAsync());
        Assert.Equal(Tenant, body.RootElement.GetProperty("tenantId").GetString());

        using var response = await PostPage(AccountsPage, body.RootElement.GetProperty("accessToken").GetString());
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // ---- 403: authenticated, but not for this tenant or not staff ----

    [Fact]
    public async Task Token_for_another_tenant_is_403_TenantMismatch()
    {
        using var response = await PostPage(AccountsPage, _api.Token(tenantId: CrmApiFactory.OtherTenant));

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("TenantMismatch", await Title(response));
    }

    [Fact]
    public async Task Write_with_a_token_for_another_tenant_is_403_and_writes_nothing()
    {
        var name = $"must-not-exist-{Guid.NewGuid():N}";
        using var response = await Send(HttpMethod.Post, $"/api/{Tenant}/CRM/ListViews/v1/", _api.Token(tenantId: CrmApiFactory.OtherTenant),
            $$"""{"name":"{{name}}","entityType":"lead","visibility":"OnlyMe"}""");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);

        using var list = await Send(HttpMethod.Post, $"/api/{Tenant}/CRM/ListViews/v1/GetAll", _api.Token(), """{"entityType":"lead"}""");
        Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        Assert.DoesNotContain(name, await list.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Token_without_a_tenant_claim_is_403_TenantMismatch()
    {
        var claims = StaffClaims(Tenant);
        claims.Remove("tid");

        using var response = await PostPage(AccountsPage, _api.HandMadeToken(claims));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("TenantMismatch", await Title(response));
    }

    [Theory]
    [InlineData("PortalCustomer")]
    [InlineData("SystemIntegration")]
    public async Task Valid_token_of_another_user_type_is_403(string userType)
    {
        using var response = await PostPage(AccountsPage, _api.Token(userType: userType));
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Valid_token_with_an_unknown_tenant_in_the_url_is_400_TenantRequired()
    {
        using var response = await PostPage($"/api/{CrmApiFactory.OtherTenant}/CRM/Accounts/v1/page", _api.Token());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("TenantRequired", await Title(response));
    }

    // ---- open endpoints ----

    [Fact]
    public async Task Dev_token_endpoint_is_open_and_404s_an_unknown_user()
    {
        using var known = await _client.PostAsync("/api/dev/token", Json("{}"));
        Assert.Equal(HttpStatusCode.OK, known.StatusCode);

        using var unknown = await _client.PostAsync("/api/dev/token", Json("""{"user":"nobody"}"""));
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
    }

    [Theory]
    [InlineData("/swagger/v1/swagger.json")]
    [InlineData("/swagger/index.html")]
    public async Task Swagger_is_open(string path)
    {
        using var response = await _client.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Cors_preflight_is_answered_without_a_token()
    {
        using var request = new HttpRequestMessage(HttpMethod.Options, AccountsPage);
        request.Headers.Add("Origin", "http://localhost:4200");
        request.Headers.Add("Access-Control-Request-Method", "POST");
        request.Headers.Add("Access-Control-Request-Headers", "content-type,authorization");

        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    // ---- gRPC: the same policy; ASP.NET answers HTTP 401, which gRPC clients report as Unauthenticated ----

    [Fact]
    public async Task Grpc_call_without_a_token_is_401()
    {
        using var request = GrpcRequest(token: null);
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Grpc_call_with_a_token_for_another_tenant_is_PermissionDenied()
    {
        using var request = GrpcRequest(_api.Token(tenantId: CrmApiFactory.OtherTenant));
        using var response = await _client.SendAsync(request);
        await response.Content.ReadAsByteArrayAsync();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("7", GrpcStatus(response)); // PermissionDenied
    }

    // ---- helpers ----

    private static Dictionary<string, object> StaffClaims(string tenant) => new()
    {
        ["sub"] = CrmApiFactory.ManagerId,
        ["tid"] = tenant,
        ["utype"] = "InternalStaff",
    };

    private Task<HttpResponseMessage> PostPage(string path, string? token) =>
        Send(HttpMethod.Post, path, token, """{"pageIndex":1,"pageSize":10}""");

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, string? token, string body)
    {
        using var request = new HttpRequestMessage(method, path) { Content = Json(body) };
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        return await _client.SendAsync(request);
    }

    private static StringContent Json(string body) => new(body, Encoding.UTF8, "application/json");

    private static async Task<string?> Title(HttpResponseMessage response)
    {
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return body.RootElement.TryGetProperty("title", out var title) ? title.GetString() : null;
    }

    /// <summary>A raw unary gRPC call (CRMAccounts.GetPage, an empty request message) over HTTP/2.</summary>
    private static HttpRequestMessage GrpcRequest(string? token)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/api.crm.account.v1.CRMAccounts/GetPage")
        {
            Version = HttpVersion.Version20,
            VersionPolicy = HttpVersionPolicy.RequestVersionExact,
            // gRPC framing: not compressed (0), length 0, no message bytes = the default request.
            Content = new ByteArrayContent(new byte[5]),
        };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/grpc");
        request.Headers.TryAddWithoutValidation("TE", "trailers");
        request.Headers.Add("X-Tenant-Id", Tenant);
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        return request;
    }

    private static string? GrpcStatus(HttpResponseMessage response) =>
        response.TrailingHeaders.TryGetValues("grpc-status", out var trailer) ? trailer.FirstOrDefault()
        : response.Headers.TryGetValues("grpc-status", out var header) ? header.FirstOrDefault()
        : null;
}
