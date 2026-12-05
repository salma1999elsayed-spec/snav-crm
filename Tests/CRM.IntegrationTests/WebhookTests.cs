using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Tenants;
using CRM.Webhooks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Batch 12: webhook endpoints (registered by workspace admins) and the receiver /api/webhooks/{provider}/{id}:
/// endpoint → signature and timestamp → tenant → recorded once. Endpoints are registered per test.
/// </summary>
public sealed class WebhookTests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public WebhookTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string AdminToken => _api.Token(userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    [Fact]
    public async Task An_admin_registers_an_endpoint_and_sees_its_secret_once()
    {
        using var response = await Admin(HttpMethod.Post, "Webhooks/v1", new { name = "Payments", provider = "generic" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
        using var json = await Json(response);
        var secret = json.RootElement.GetProperty("secret").GetString()!;
        var view = json.RootElement.GetProperty("endpoint");
        var id = view.GetProperty("id").GetGuid();

        Assert.Matches("^whsec_[A-Za-z0-9_-]{43}$", secret);
        Assert.Equal($"/api/webhooks/generic/{id}", view.GetProperty("url").GetString());
        Assert.Equal(secret[..10], view.GetProperty("secretHint").GetString());

        var stored = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().WebhookEndpoints.AsNoTracking().SingleAsync(e => e.Id == id));
        Assert.Equal(Dev, stored.TenantId);
        Assert.DoesNotContain(secret, stored.ProtectedSecret);
        Assert.DoesNotContain(secret[10..], stored.ProtectedSecret + stored.SecretHint);

        using var list = await Admin(HttpMethod.Get, "Webhooks/v1");
        var listed = await list.Content.ReadAsStringAsync();
        Assert.Contains(id.ToString(), listed);
        Assert.DoesNotContain(secret, listed);
        Assert.DoesNotContain(stored.ProtectedSecret, listed);
    }

    [Fact]
    public async Task Only_admins_manage_endpoints_and_input_is_validated()
    {
        using (var staff = await Send(HttpMethod.Get, Dev, "Webhooks/v1", _api.Token()))
        {
            Assert.Equal(HttpStatusCode.Forbidden, staff.StatusCode);
        }
        using (var anonymous = await Send(HttpMethod.Get, Dev, "Webhooks/v1", token: null))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        using var invalid = await Admin(HttpMethod.Post, "Webhooks/v1", new { name = "", provider = "stripe" });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var errors = (await Json(invalid)).RootElement.GetProperty("errors");
        Assert.True(errors.TryGetProperty("name", out _));
        Assert.True(errors.TryGetProperty("provider", out _));
    }

    [Fact]
    public async Task A_signed_delivery_is_recorded_in_the_endpoints_tenant_only()
    {
        var (id, secret) = await Register();
        var body = """{"event":"invoice.paid","amount":125.5}""";

        using var response = await Deliver(id, secret, body, eventType: "invoice.paid");
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var deliveryId = (await Json(response)).RootElement.GetProperty("deliveryId").GetGuid();

        var delivery = await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().AsNoTracking().SingleAsync(d => d.Id == deliveryId));
        Assert.Equal(id, delivery.EndpointId);
        Assert.Equal(Dev, delivery.TenantId);
        Assert.Equal(body, delivery.Payload);
        Assert.Equal("invoice.paid", delivery.EventType);
        Assert.Equal(0, await _api.WithDb(Dev2, db => db.Set<WebhookDelivery>().CountAsync(d => d.Id == deliveryId)));

        var endpoint = await _api.WithServices(sp => sp.GetRequiredService<AuthDbContext>().WebhookEndpoints.AsNoTracking().SingleAsync(e => e.Id == id));
        Assert.Equal(1, endpoint.DeliveryCount);
        Assert.NotNull(endpoint.LastDeliveryAt);
    }

    [Fact]
    public async Task A_wrong_signature_is_401()
    {
        var (id, secret) = await Register();
        var (_, otherSecret) = await Register();
        var body = """{"event":"x"}""";
        var timestamp = Now();

        foreach (var signature in new[]
        {
            $"v1={WebhookSignature.Compute(otherSecret, timestamp, Encoding.UTF8.GetBytes(body))}",           // another endpoint's secret
            $"v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body + " "))}",          // body changed
            $"v1={WebhookSignature.Compute(secret, (long.Parse(timestamp) - 1).ToString(), Encoding.UTF8.GetBytes(body))}", // timestamp changed
            "v1=not-hex",
            WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body)),                         // no "v1="
        })
        {
            using var response = await DeliverRaw(id, body, timestamp, signature);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("InvalidSignature", await Title(response));
        }
        Assert.Equal(0, await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == id)));
    }

    [Fact]
    public async Task Missing_headers_are_401()
    {
        var (id, secret) = await Register();
        var body = "{}";
        var timestamp = Now();
        var signature = $"v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body))}";

        foreach (var (ts, sig) in new[] { ((string?)null, (string?)signature), (timestamp, null), (null, null) })
        {
            using var response = await DeliverRaw(id, body, ts, sig);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("MissingSignature", await Title(response));
        }
    }

    [Fact]
    public async Task A_timestamp_outside_the_window_is_401_even_when_correctly_signed()
    {
        var (id, secret) = await Register();
        var body = "{}";
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        foreach (var timestamp in new[] { (now - 301).ToString(), (now + 301).ToString(), "abc", "-5" })
        {
            using var response = await DeliverRaw(id, body, timestamp, $"v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body))}");
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("TimestampOutOfRange", await Title(response));
        }
        using var inside = await DeliverRaw(id, body, (now - 290).ToString(), $"v1={WebhookSignature.Compute(secret, (now - 290).ToString(), Encoding.UTF8.GetBytes(body))}");
        Assert.Equal(HttpStatusCode.Accepted, inside.StatusCode);
    }

    [Fact]
    public async Task The_same_signed_request_is_accepted_once()
    {
        var (id, secret) = await Register();
        var body = """{"event":"replay-me"}""";
        var timestamp = Now();
        var signature = $"v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body))}";

        using (var first = await DeliverRaw(id, body, timestamp, signature))
        {
            Assert.Equal(HttpStatusCode.Accepted, first.StatusCode);
        }
        using (var replay = await DeliverRaw(id, body, timestamp, signature))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
            Assert.Equal("ReplayedDelivery", await Title(replay));
        }
        Assert.Equal(1, await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == id)));
    }

    [Fact]
    public async Task Several_v1_values_are_accepted_while_secrets_rotate()
    {
        var (id, secret) = await Register();
        var body = "{}";
        var timestamp = Now();
        var header = $"v1={new string('0', 64)}, v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body))}";
        using var response = await DeliverRaw(id, body, timestamp, header);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
    }

    [Fact]
    public async Task Unknown_revoked_and_wrong_provider_endpoints_are_404()
    {
        var (id, secret) = await Register();

        using (var unknown = await Deliver(Guid.NewGuid(), secret, "{}"))
        {
            Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        }
        using (var wrongProvider = await Deliver(id, secret, "{}", provider: "stripe"))
        {
            Assert.Equal(HttpStatusCode.NotFound, wrongProvider.StatusCode);
        }

        // Another workspace's admin cannot revoke it; its own admin can, and then it is gone.
        var dev2Admin = _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        using (var foreign = await Send(HttpMethod.Delete, Dev2, $"Webhooks/v1/{id}", dev2Admin))
        {
            Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
        }
        using (var revoke = await Admin(HttpMethod.Delete, $"Webhooks/v1/{id}"))
        {
            Assert.Equal(HttpStatusCode.NoContent, revoke.StatusCode);
        }
        using (var revoked = await Deliver(id, secret, "{}"))
        {
            Assert.Equal(HttpStatusCode.NotFound, revoked.StatusCode);
        }
        using var list = await Admin(HttpMethod.Get, "Webhooks/v1");
        Assert.Contains("Revoked", await list.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Admins_see_only_their_own_workspaces_endpoints()
    {
        var (devId, _) = await Register();
        var dev2Id = await RegisterInDev2();
        var dev2Admin = _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

        var devList = await (await Admin(HttpMethod.Get, "Webhooks/v1")).Content.ReadAsStringAsync();
        var dev2List = await (await Send(HttpMethod.Get, Dev2, "Webhooks/v1", dev2Admin)).Content.ReadAsStringAsync();
        Assert.Contains(devId.ToString(), devList);
        Assert.DoesNotContain(dev2Id.Id.ToString(), devList);
        Assert.Contains(dev2Id.Id.ToString(), dev2List);
        Assert.DoesNotContain(devId.ToString(), dev2List);
    }

    [Fact]
    public async Task An_inactive_workspace_gets_403_but_only_after_the_signature_checks_out()
    {
        var (id, secret) = await RegisterInDev2();
        try
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Suspended));
            using (var unsigned = await DeliverRaw(id, "{}", Now(), "v1=" + new string('0', 64)))
            {
                Assert.Equal(HttpStatusCode.Unauthorized, unsigned.StatusCode); // no tenant information for unverified callers
            }
            using var signed = await Deliver(id, secret, "{}");
            Assert.Equal(HttpStatusCode.Forbidden, signed.StatusCode);
            Assert.Equal("TenantInactive", await Title(signed));
        }
        finally
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Active));
        }
        using var active = await Deliver(id, secret, """{"after":"reactivation"}""");
        Assert.Equal(HttpStatusCode.Accepted, active.StatusCode);
        Assert.Equal(1, await _api.WithDb(Dev2, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == id)));
    }

    [Fact]
    public async Task An_oversized_body_is_413_and_a_staff_token_is_not_needed()
    {
        var (id, secret) = await Register();
        using (var huge = await Deliver(id, secret, new string('x', 300 * 1024)))
        {
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, huge.StatusCode);
        }

        // A bearer token on the request changes nothing: the signature is the credential.
        var body = "{}";
        var timestamp = Now();
        using var request = DeliveryRequest(id, body, timestamp, $"v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body))}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(tenantId: Dev2));
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
    }

    // ---- helpers ----

    private static string Now() => DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();

    private async Task<(Guid Id, string Secret)> Register()
    {
        using var response = await Admin(HttpMethod.Post, "Webhooks/v1", new { name = "test endpoint", provider = "generic" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var json = await Json(response);
        return (json.RootElement.GetProperty("endpoint").GetProperty("id").GetGuid(), json.RootElement.GetProperty("secret").GetString()!);
    }

    private Task<(Guid Id, string Secret)> RegisterInDev2() =>
        _api.WithServices(async sp =>
        {
            var (errors, registered) = await sp.GetRequiredService<WebhookService>()
                .RegisterAsync(Dev2, "dev2-admin", new RegisterWebhookRequest("dev2 endpoint", "generic"), default);
            Assert.Null(errors);
            return (registered!.Endpoint.Id, registered.Secret);
        });

    private Task<HttpResponseMessage> Deliver(Guid id, string secret, string body, string provider = "generic", string? eventType = null)
    {
        var timestamp = Now();
        return DeliverRaw(id, body, timestamp, $"v1={WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(body))}", provider, eventType);
    }

    private async Task<HttpResponseMessage> DeliverRaw(Guid id, string body, string? timestamp, string? signature,
        string provider = "generic", string? eventType = null)
    {
        using var request = DeliveryRequest(id, body, timestamp, signature, provider);
        if (eventType is not null) request.Headers.Add(WebhookSignature.EventHeader, eventType);
        return await _client.SendAsync(request);
    }

    private static HttpRequestMessage DeliveryRequest(Guid id, string body, string? timestamp, string? signature, string provider = "generic")
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/{provider}/{id}")
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json"),
        };
        if (timestamp is not null) request.Headers.Add(WebhookSignature.TimestampHeader, timestamp);
        if (signature is not null) request.Headers.Add(WebhookSignature.SignatureHeader, signature);
        return request;
    }

    private Task<HttpResponseMessage> Admin(HttpMethod method, string path, object? body = null) => Send(method, Dev, path, AdminToken, body);

    private async Task<HttpResponseMessage> Send(HttpMethod method, string tenant, string path, string? token, object? body = null)
    {
        using var request = new HttpRequestMessage(method, $"/api/{tenant}/CRM/{path}");
        if (body is not null) request.Content = JsonContent.Create(body);
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static async Task<string?> Title(HttpResponseMessage response) =>
        (await Json(response)).RootElement.GetProperty("title").GetString();
}
