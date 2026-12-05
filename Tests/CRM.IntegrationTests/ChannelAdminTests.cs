using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Conversations;
using CRM.Webhooks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step A3: the channel admin API (Channels/v1) for workspace admins: access, tenant isolation, write-only
/// credentials, webhook linking, the sandbox test message, health checks and the delete guard. Every channel account
/// a test creates is named "t-a3 …" and removed (with its conversations) afterwards.
/// </summary>
public sealed class ChannelAdminTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-a3 ";

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public ChannelAdminTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string AdminToken => _api.Token(userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    public System.Threading.Tasks.Task InitializeAsync() => System.Threading.Tasks.Task.CompletedTask;

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        foreach (var tenant in new[] { Dev, Dev2 })
        {
            await _api.WithDb(tenant, async db =>
            {
                var ids = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(Prefix)).Select(a => a.Id).ToListAsync();
                db.RemoveRange(await db.Set<Conversation>().Where(c => ids.Contains(c.ChannelAccountId)).ToListAsync()); // messages cascade
                await db.SaveChangesAsync();
                db.RemoveRange(await db.Set<ChannelAccount>().Where(a => ids.Contains(a.Id)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    [Fact]
    public async Task Only_admins_manage_channels()
    {
        var id = await CreateSandbox();
        foreach (var (method, path) in new[]
        {
            (HttpMethod.Get, "Channels/v1"), (HttpMethod.Get, $"Channels/v1/{id}"), (HttpMethod.Post, "Channels/v1"),
            (HttpMethod.Put, $"Channels/v1/{id}"), (HttpMethod.Delete, $"Channels/v1/{id}"),
            (HttpMethod.Post, $"Channels/v1/{id}/health-check"), (HttpMethod.Post, $"Channels/v1/{id}/test-message"),
        })
        {
            using var staff = await Send(method, Dev, path, _api.Token(), new { name = Prefix + "x", channelType = "Sandbox" });
            Assert.Equal(HttpStatusCode.Forbidden, staff.StatusCode);
            using var anonymous = await Send(method, Dev, path, token: null, new { name = Prefix + "x", channelType = "Sandbox" });
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        Assert.Equal(1, await _api.WithDb(db => db.Set<ChannelAccount>().CountAsync(a => a.Name.StartsWith(Prefix))));
    }

    [Fact]
    public async Task Input_is_validated_and_the_channel_type_is_fixed()
    {
        using (var invalid = await Admin(HttpMethod.Post, "Channels/v1",
                   new { channelType = "Fax", name = " ", externalAccountId = new string('x', 201), firstResponseSlaMinutes = 0 }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            var errors = (await Json(invalid)).RootElement.GetProperty("errors");
            foreach (var key in new[] { "channelType", "name", "externalAccountId", "firstResponseSlaMinutes" })
            {
                Assert.True(errors.TryGetProperty(key, out _), key);
            }
        }
        using (var tooLong = await Admin(HttpMethod.Post, "Channels/v1", new { channelType = "sandbox", name = Prefix + "sla", firstResponseSlaMinutes = 10081 }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        }

        var id = await CreateSandbox();
        using var retype = await Admin(HttpMethod.Put, $"Channels/v1/{id}", new { channelType = "WhatsApp" });
        Assert.Equal(HttpStatusCode.BadRequest, retype.StatusCode);
        Assert.True((await Json(retype)).RootElement.GetProperty("errors").TryGetProperty("channelType", out _));

        // A partial update: only what is sent changes.
        using var renamed = await Admin(HttpMethod.Put, $"Channels/v1/{id}", new { name = Prefix + "renamed", firstResponseSlaMinutes = 45 });
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        var view = (await Json(renamed)).RootElement;
        Assert.Equal(Prefix + "renamed", view.GetProperty("name").GetString());
        Assert.Equal(45, view.GetProperty("firstResponseSlaMinutes").GetInt32());
        Assert.Equal("Sandbox", view.GetProperty("channelType").GetString());
        Assert.Equal("sbx-ext", view.GetProperty("externalAccountId").GetString());
        Assert.Equal("Disconnected", view.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Credentials_are_write_only_encrypted_and_kept_out_of_the_audit_log()
    {
        const string secret = "wa-token-ABCDEFGH-1234-secret-9z8y";
        using var created = await Admin(HttpMethod.Post, "Channels/v1",
            new { channelType = "WhatsApp", name = Prefix + "creds", externalAccountId = "1555000", credentials = secret });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var text = await created.Content.ReadAsStringAsync();
        Assert.DoesNotContain(secret, text);
        var view = JsonDocument.Parse(text).RootElement;
        var id = view.GetProperty("id").GetGuid();
        Assert.True(view.GetProperty("hasCredentials").GetBoolean());
        Assert.Equal("••••9z8y", view.GetProperty("credentialsHint").GetString());
        Assert.False(view.TryGetProperty("credentials", out _));
        Assert.False(view.GetProperty("supportsTestMessage").GetBoolean());

        var stored = await _api.WithDb(db => db.Set<ChannelAccount>().AsNoTracking().SingleAsync(a => a.Id == id));
        Assert.NotNull(stored.Credentials);
        Assert.DoesNotContain(secret, stored.Credentials);

        foreach (var path in new[] { "Channels/v1", $"Channels/v1/{id}" })
        {
            var listed = await (await Admin(HttpMethod.Get, path)).Content.ReadAsStringAsync();
            Assert.Contains(id.ToString(), listed);
            Assert.DoesNotContain(secret, listed);
            Assert.DoesNotContain(stored.Credentials!, listed);
        }

        // Replaced, then cleared; the audit log never holds them.
        using (var replaced = await Admin(HttpMethod.Put, $"Channels/v1/{id}", new { credentials = "another-secret-value-0000" }))
        {
            Assert.Equal("••••0000", (await Json(replaced)).RootElement.GetProperty("credentialsHint").GetString());
        }
        using (var both = await Admin(HttpMethod.Put, $"Channels/v1/{id}", new { credentials = "x", clearCredentials = true }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, both.StatusCode);
        }
        using (var cleared = await Admin(HttpMethod.Put, $"Channels/v1/{id}", new { clearCredentials = true }))
        {
            var clearedView = (await Json(cleared)).RootElement;
            Assert.False(clearedView.GetProperty("hasCredentials").GetBoolean());
            Assert.Equal(JsonValueKind.Null, clearedView.GetProperty("credentialsHint").ValueKind);
        }
        var audit = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == nameof(ChannelAccount) && a.EntityId == id.ToString()).Select(a => a.Changes ?? "").ToListAsync());
        Assert.Equal(3, audit.Count); // create, replace, clear
        Assert.All(audit, changes =>
        {
            Assert.DoesNotContain(secret, changes);
            Assert.DoesNotContain("another-secret-value", changes);
            Assert.DoesNotContain(stored.Credentials!, changes);
        });
        Assert.Contains(audit, changes => changes.Contains("[redacted]"));
    }

    [Fact]
    public async Task A_webhook_endpoint_of_the_workspace_is_linked_once_and_can_be_unlinked()
    {
        var sandboxEndpoint = await RegisterEndpoint("sandbox");
        var genericEndpoint = await RegisterEndpoint("generic");
        var foreignEndpoint = await _api.WithServices(async sp => (await sp.GetRequiredService<WebhookService>()
            .RegisterAsync(Dev2, "dev2-admin", new RegisterWebhookRequest("dev2 sandbox", "sandbox"), default)).Registered!.Endpoint.Id);

        using (var linked = await Admin(HttpMethod.Post, "Channels/v1",
                   new { channelType = "Sandbox", name = Prefix + "linked", externalAccountId = "sbx-a3", webhookEndpointId = sandboxEndpoint }))
        {
            Assert.Equal(HttpStatusCode.Created, linked.StatusCode);
            var webhook = (await Json(linked)).RootElement.GetProperty("webhook");
            Assert.Equal($"/api/webhooks/sandbox/{sandboxEndpoint}", webhook.GetProperty("url").GetString());
            Assert.Equal("Active", webhook.GetProperty("status").GetString());
        }
        var first = await _api.WithDb(db => db.Set<ChannelAccount>().Where(a => a.WebhookEndpointId == sandboxEndpoint).Select(a => a.Id).SingleAsync());

        // Not for this channel's provider, another workspace's, unknown, or a channel type without webhooks yet: 400.
        foreach (var (type, endpoint) in new[] { ("Sandbox", genericEndpoint), ("Sandbox", foreignEndpoint), ("Sandbox", Guid.NewGuid()), ("WhatsApp", sandboxEndpoint) })
        {
            using var refused = await Admin(HttpMethod.Post, "Channels/v1", new { channelType = type, name = Prefix + "refused", webhookEndpointId = endpoint });
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            Assert.True((await Json(refused)).RootElement.GetProperty("errors").TryGetProperty("webhookEndpointId", out _));
        }

        // Already linked to another account: 409, on create and on update.
        var second = await CreateSandbox();
        using (var taken = await Admin(HttpMethod.Post, "Channels/v1", new { channelType = "Sandbox", name = Prefix + "taken", webhookEndpointId = sandboxEndpoint }))
        {
            Assert.Equal(HttpStatusCode.Conflict, taken.StatusCode);
            Assert.Equal("WebhookEndpointInUse", await Title(taken));
        }
        using (var takenOnUpdate = await Admin(HttpMethod.Put, $"Channels/v1/{second}", new { webhookEndpointId = sandboxEndpoint }))
        {
            Assert.Equal(HttpStatusCode.Conflict, takenOnUpdate.StatusCode);
        }

        // Unlinked from the first, it can go to the second; a revoked endpoint shows as such.
        using (var unlinked = await Admin(HttpMethod.Put, $"Channels/v1/{first}", new { unlinkWebhookEndpoint = true }))
        {
            Assert.Equal(JsonValueKind.Null, (await Json(unlinked)).RootElement.GetProperty("webhook").ValueKind);
        }
        using (var moved = await Admin(HttpMethod.Put, $"Channels/v1/{second}", new { webhookEndpointId = sandboxEndpoint }))
        {
            Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
        }
        using (await Admin(HttpMethod.Delete, $"Webhooks/v1/{sandboxEndpoint}")) { }
        using var afterRevoke = await Admin(HttpMethod.Get, $"Channels/v1/{second}");
        Assert.Equal("Revoked", (await Json(afterRevoke)).RootElement.GetProperty("webhook").GetProperty("status").GetString());
    }

    [Fact]
    public async Task Another_workspaces_admin_cannot_see_or_change_a_channel()
    {
        var id = await CreateSandbox();
        var dev2Admin = _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

        var dev2List = await (await Send(HttpMethod.Get, Dev2, "Channels/v1", dev2Admin)).Content.ReadAsStringAsync();
        Assert.DoesNotContain(id.ToString(), dev2List);
        foreach (var (method, path) in new[]
        {
            (HttpMethod.Get, $"Channels/v1/{id}"), (HttpMethod.Put, $"Channels/v1/{id}"), (HttpMethod.Delete, $"Channels/v1/{id}"),
            (HttpMethod.Post, $"Channels/v1/{id}/health-check"), (HttpMethod.Post, $"Channels/v1/{id}/test-message"),
        })
        {
            using var response = await Send(method, Dev2, path, dev2Admin, new { name = Prefix + "hijacked" });
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        // A Dev token on the Dev2 URL is refused by the tenant filter.
        using (var crossed = await Send(HttpMethod.Get, Dev2, "Channels/v1", AdminToken))
        {
            Assert.Equal(HttpStatusCode.Forbidden, crossed.StatusCode);
        }
        var stored = await _api.WithDb(db => db.Set<ChannelAccount>().AsNoTracking().SingleAsync(a => a.Id == id));
        Assert.StartsWith(Prefix + "sandbox", stored.Name);
        Assert.Equal(0, await _api.WithDb(Dev2, db => db.Set<ChannelAccount>().CountAsync(a => a.Id == id)));
    }

    [Fact]
    public async Task A_sandbox_test_message_becomes_an_inbound_conversation()
    {
        var id = await CreateSandbox(sla: 30);
        using var first = await Admin(HttpMethod.Post, $"Channels/v1/{id}/test-message", new { text = "Hello from the test", handle = "a3-tester" });
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        var conversationId = (await Json(first)).RootElement.GetProperty("conversationId").GetGuid();
        using var second = await Admin(HttpMethod.Post, $"Channels/v1/{id}/test-message", new { handle = "a3-tester" });
        Assert.Equal(conversationId, (await Json(second)).RootElement.GetProperty("conversationId").GetGuid());

        var conversation = await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == conversationId));
        Assert.Equal(id, conversation.ChannelAccountId);
        Assert.Equal("a3-tester", conversation.CustomerHandle);
        Assert.Equal(ConversationStatus.Open, conversation.Status);
        Assert.Equal(2, conversation.UnreadCount);
        Assert.Equal(conversation.FirstInboundAt!.Value.AddMinutes(30), conversation.FirstResponseDueAt);
        Assert.Equal(CrmApiFactory.ManagerId, conversation.OwnerId); // sent by an admin: theirs, unlike webhook deliveries
        var messages = await _api.WithDb(db => db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ConversationId == conversationId)
            .OrderBy(m => m.CreatedAt).ToListAsync());
        Assert.Equal(2, messages.Count);
        Assert.All(messages, m => Assert.Equal(MessageDirection.Inbound, m.Direction));
        Assert.Equal("Hello from the test", messages[0].Body);
        Assert.Equal("Test message from MyCRM channel settings.", messages[1].Body);

        using var listed = await Admin(HttpMethod.Get, $"Channels/v1/{id}");
        Assert.Equal(1, (await Json(listed)).RootElement.GetProperty("conversationCount").GetInt32());

        // Other channel types: 409; too long: 400.
        var whatsApp = await Create(new { channelType = "WhatsApp", name = Prefix + "wa" });
        using (var notSandbox = await Admin(HttpMethod.Post, $"Channels/v1/{whatsApp}/test-message", new { }))
        {
            Assert.Equal(HttpStatusCode.Conflict, notSandbox.StatusCode);
            Assert.Equal("NotSandbox", await Title(notSandbox));
        }
        using var tooLong = await Admin(HttpMethod.Post, $"Channels/v1/{id}/test-message", new { text = new string('x', 4001) });
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
    }

    [Fact]
    public async Task Health_checks_are_recorded_with_the_providers_reason()
    {
        var id = await CreateSandbox();
        using (var checkedHealth = await Admin(HttpMethod.Post, $"Channels/v1/{id}/health-check"))
        {
            Assert.Equal(HttpStatusCode.OK, checkedHealth.StatusCode);
            var view = (await Json(checkedHealth)).RootElement;
            Assert.Equal("Connected", view.GetProperty("status").GetString());
            Assert.NotEqual(JsonValueKind.Null, view.GetProperty("lastHealthCheckAt").ValueKind);
        }
        // Every type has a provider now (their own tests); one not set up yet is recorded Disconnected, with why.
        var linkedIn = await Create(new { channelType = "LinkedIn", name = Prefix + "li health" });
        using (var notSetUp = await Admin(HttpMethod.Post, $"Channels/v1/{linkedIn}/health-check"))
        {
            Assert.Equal(HttpStatusCode.OK, notSetUp.StatusCode);
        }
        var stored = await _api.WithDb(db => db.Set<ChannelAccount>().AsNoTracking().SingleAsync(a => a.Id == linkedIn));
        Assert.Equal((ChannelAccountStatus.Disconnected, "Set the organization URN (urn:li:organization:…) first."), (stored.Status, stored.LastError));
    }

    [Fact]
    public async Task A_channel_with_conversations_cannot_be_deleted()
    {
        var used = await CreateSandbox();
        using (await Admin(HttpMethod.Post, $"Channels/v1/{used}/test-message", new { })) { }
        using (var refused = await Admin(HttpMethod.Delete, $"Channels/v1/{used}"))
        {
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal("HasConversations", await Title(refused));
        }
        Assert.Equal(1, await _api.WithDb(db => db.Set<ChannelAccount>().CountAsync(a => a.Id == used)));

        var unused = await CreateSandbox();
        using (var deleted = await Admin(HttpMethod.Delete, $"Channels/v1/{unused}"))
        {
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        }
        using var gone = await Admin(HttpMethod.Get, $"Channels/v1/{unused}");
        Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        Assert.Equal(1, await _api.WithDb(db => db.Set<AuditLog>().CountAsync(a => a.EntityName == nameof(ChannelAccount)
            && a.EntityId == unused.ToString() && a.Action == "Delete")));
    }

    // ---- helpers ----

    private Task<Guid> CreateSandbox(int? sla = null) =>
        Create(new { channelType = "Sandbox", name = Prefix + "sandbox " + Guid.NewGuid().ToString("N")[..6], externalAccountId = "sbx-ext", firstResponseSlaMinutes = sla });

    private async Task<Guid> Create(object body)
    {
        using var response = await Admin(HttpMethod.Post, "Channels/v1", body);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.GetProperty("id").GetGuid();
    }

    private async Task<Guid> RegisterEndpoint(string provider)
    {
        using var response = await Admin(HttpMethod.Post, "Webhooks/v1", new { name = "a3 endpoint", provider });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.GetProperty("endpoint").GetProperty("id").GetGuid();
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
