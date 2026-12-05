using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using BuildingBlocks.Web;
using CRM.Conversations;
using CRM.Tenants;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Notification = CRM.Models.Notification;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step A6: /hubs/crm. Who may connect (staff tokens of an active workspace that the tenant query value names) and what
/// they receive: hints (ids, reasons, times; never message text) for their workspace and for themselves only.
/// </summary>
public sealed class RealtimeHubTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Manager = CrmApiFactory.ManagerId;
    private const string Rep = CrmApiFactory.RepId;
    private const string ChannelPrefix = "t-a6 ";
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(10);

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly List<HubConnection> _connections = new();

    public RealtimeHubTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public System.Threading.Tasks.Task InitializeAsync() => System.Threading.Tasks.Task.CompletedTask;

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        foreach (var connection in _connections) await connection.DisposeAsync();
        foreach (var tenant in new[] { Dev, Dev2 })
        {
            await _api.WithDb(tenant, async db =>
            {
                var channels = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(ChannelPrefix)).Select(a => a.Id).ToListAsync();
                var conversations = await db.Set<Conversation>().Where(c => channels.Contains(c.ChannelAccountId)).ToListAsync();
                var ids = conversations.Select(c => c.Id).ToList();
                db.RemoveRange(await db.Set<Notification>().Where(n => n.TargetEntityId != null && ids.Contains(n.TargetEntityId.Value)).ToListAsync());
                db.RemoveRange(conversations);
                await db.SaveChangesAsync();
                db.RemoveRange(await db.Set<ChannelAccount>().Where(a => channels.Contains(a.Id)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- who may connect ----

    [Fact]
    public async Task Only_staff_of_the_named_active_workspace_may_connect()
    {
        using (var anonymous = await Negotiate(Dev, token: null))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        using (var invalid = await Negotiate(Dev, token: "not-a-jwt"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, invalid.StatusCode);
        }
        using (var portal = await Negotiate(Dev, _api.Token(userType: "PortalCustomer", userId: Guid.NewGuid().ToString())))
        {
            Assert.Equal(HttpStatusCode.Forbidden, portal.StatusCode);
        }
        using (var apiKey = await NegotiateWithApiKey(Dev))
        {
            Assert.Equal(HttpStatusCode.Forbidden, apiKey.StatusCode);
        }
        using (var noTenant = await Negotiate(tenant: null, _api.Token()))
        {
            Assert.Equal(HttpStatusCode.BadRequest, noTenant.StatusCode);
            Assert.Equal("TenantRequired", await Title(noTenant));
        }
        using (var otherTenant = await Negotiate(Dev2, _api.Token()))
        {
            Assert.Equal(HttpStatusCode.Forbidden, otherTenant.StatusCode); // a Dev token naming Dev2
            Assert.Equal("TenantMismatch", await Title(otherTenant));
        }
        using (var staff = await Negotiate(Dev, _api.Token()))
        {
            Assert.Equal(HttpStatusCode.OK, staff.StatusCode);
        }
        using (var dev2 = await Negotiate(Dev2, _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString())))
        {
            Assert.Equal(HttpStatusCode.OK, dev2.StatusCode);
        }
    }

    [Fact]
    public async Task An_inactive_workspace_cannot_connect()
    {
        var token = _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString());
        try
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Suspended));
            using var suspended = await Negotiate(Dev2, token);
            Assert.Equal(HttpStatusCode.Forbidden, suspended.StatusCode);
            Assert.Equal("TenantInactive", await Title(suspended));
        }
        finally
        {
            await _api.WithServices(sp => sp.GetRequiredService<TenantDirectory>().SetStatusAsync(Dev2, TenantStatus.Active));
        }
    }

    [Fact]
    public async Task The_query_string_token_is_read_on_the_hub_only()
    {
        var token = _api.Token();
        using (var hub = await _client.PostAsync($"/hubs/crm/negotiate?negotiateVersion=1&tenant={Dev}&access_token={token}", null))
        {
            Assert.Equal(HttpStatusCode.OK, hub.StatusCode);
        }
        using (var elsewhere = await _client.GetAsync($"/api/auth/me?access_token={token}"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, elsewhere.StatusCode);
        }
        using var page = await _client.PostAsync($"/api/{Dev}/CRM/Accounts/v1/page?access_token={token}",
            JsonContent.Create(new { pageIndex = 1, pageSize = 1 }));
        Assert.Equal(HttpStatusCode.Unauthorized, page.StatusCode);
    }

    // ---- what is delivered ----

    [Fact]
    public async Task Workspace_hints_reach_its_staff_over_websockets_and_long_polling_and_no_one_else()
    {
        var devSocket = await Connect(Dev, _api.Token(userId: Rep), webSockets: true);       // the token in the query string
        var devPolling = await Connect(Dev, _api.Token(userId: Manager), webSockets: false); // the token in the header
        var dev2 = await Connect(Dev2, _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString()), webSockets: false);

        var conversation = await Conversation(Dev, owner: null, unread: 2);
        await Post(Manager, $"Conversations/v1/{conversation}/mark-read");

        foreach (var listener in new[] { devSocket, devPolling })
        {
            var hint = await listener.Next(CrmHubEventsNames.ConversationUpdated, conversation);
            Assert.Equal("read", hint.GetProperty("reason").GetString());
            Assert.True(hint.TryGetProperty("at", out _));
        }

        // Dev2 hears its own workspace, never Dev's.
        var dev2Conversation = await Conversation(Dev2, owner: null, unread: 1);
        using (var dev2Read = await Send(HttpMethod.Post, Dev2, $"Conversations/v1/{dev2Conversation}/mark-read",
                   _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString())))
        {
            Assert.Equal(HttpStatusCode.OK, dev2Read.StatusCode);
        }
        await dev2.Next(CrmHubEventsNames.ConversationUpdated, dev2Conversation);
        Assert.DoesNotContain(dev2.All, e => e.Payload.GetRawText().Contains(conversation.ToString()));
        Assert.DoesNotContain(devSocket.All, e => e.Payload.GetRawText().Contains(dev2Conversation.ToString()));
    }

    [Fact]
    public async Task A_reply_announces_the_message_and_its_sending_without_its_text()
    {
        var listener = await Connect(Dev, _api.Token(userId: Rep), webSockets: true);
        var conversation = await Conversation(Dev, owner: null, unread: 1);
        const string text = "The confidential price is 4,200 SAR";

        using var reply = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{conversation}/replies", _api.Token(userId: Manager), new { text });
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
        var messageId = (await Json(reply)).RootElement.GetProperty("id").GetGuid();

        var created = await listener.Next(CrmHubEventsNames.MessageCreated, conversation);
        Assert.Equal((messageId, "Outbound"), (created.GetProperty("messageId").GetGuid(), created.GetProperty("direction").GetString()));
        var status = await listener.Next(CrmHubEventsNames.MessageStatusChanged, conversation);
        Assert.Equal("Sent", status.GetProperty("deliveryStatus").GetString());
        Assert.Equal("message", (await listener.Next(CrmHubEventsNames.ConversationUpdated, conversation)).GetProperty("reason").GetString());

        // Assign, status, link: each a hint; nothing anywhere carries message text.
        await Post(Manager, $"Conversations/v1/{conversation}/assign", new { ownerId = Rep });
        Assert.Equal("assigned", (await listener.Next(CrmHubEventsNames.ConversationUpdated, conversation, e => e.GetProperty("reason").GetString() == "assigned"))
            .GetProperty("reason").GetString());
        await Post(Manager, $"Conversations/v1/{conversation}/close");
        await listener.Next(CrmHubEventsNames.ConversationUpdated, conversation, e => e.GetProperty("reason").GetString() == "status");
        Assert.All(listener.All, e => Assert.DoesNotContain("4,200", e.Payload.GetRawText()));
    }

    [Fact]
    public async Task Inbound_messages_and_SLA_breaches_are_announced_and_notifications_reach_only_their_user()
    {
        var rep = await Connect(Dev, _api.Token(userId: Rep), webSockets: true);
        var manager = await Connect(Dev, _api.Token(userId: Manager), webSockets: false);

        // An inbound message (the sandbox test message: the same ingestion as webhooks) creates a conversation.
        var channel = await Channel(Dev);
        using var admin = await Send(HttpMethod.Post, Dev, $"Channels/v1/{channel}/test-message", _api.Token(userId: Manager, roles: "CRM.Admin"),
            new { text = "Hidden inbound words", handle = "a6-tester" });
        Assert.Equal(HttpStatusCode.OK, admin.StatusCode);
        var inbound = (await Json(admin)).RootElement;
        var inboundConversation = inbound.GetProperty("conversationId").GetGuid();
        var created = await rep.Next(CrmHubEventsNames.MessageCreated, inboundConversation);
        Assert.Equal((inbound.GetProperty("messageId").GetGuid(), "Inbound"), (created.GetProperty("messageId").GetGuid(), created.GetProperty("direction").GetString()));
        Assert.Equal("created", (await rep.Next(CrmHubEventsNames.ConversationUpdated, inboundConversation)).GetProperty("reason").GetString());

        // A breach of the rep's conversation: the workspace hears of it; only the rep gets the notification hint.
        var overdue = await Conversation(Dev, owner: Rep, unread: 1, due: DateTime.UtcNow.AddMinutes(-1));
        await _api.WithServices(async sp =>
        {
            using (sp.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(Dev))
            {
                return await sp.GetRequiredService<ConversationSlaSweep>().RunAsync(Dev, default);
            }
        });
        Assert.Equal("slaBreached", (await manager.Next(CrmHubEventsNames.ConversationUpdated, overdue,
            e => e.GetProperty("reason").GetString() == "slaBreached")).GetProperty("reason").GetString());
        var note = await rep.Next(CrmHubEventsNames.NotificationCreated, overdue);
        Assert.Equal("Conversation", note.GetProperty("targetEntityName").GetString());
        var stored = await _api.WithDb(db => db.Set<Notification>().AsNoTracking().SingleAsync(n => n.TargetEntityId == overdue));
        Assert.Equal(stored.Id, note.GetProperty("notificationId").GetGuid());
        await System.Threading.Tasks.Task.Delay(500);
        Assert.DoesNotContain(manager.All, e => e.Method == CrmHubEventsNames.NotificationCreated && e.Payload.GetRawText().Contains(overdue.ToString()));
        Assert.All(rep.All.Concat(manager.All), e => Assert.DoesNotContain("Hidden inbound", e.Payload.GetRawText()));
    }

    [Fact]
    public async Task A_connection_closes_when_its_token_expires()
    {
        var token = _api.HandMadeToken(new Dictionary<string, object>
        {
            [AppClaims.Subject] = Rep, [AppClaims.TenantId] = Dev, [AppClaims.UserType] = "InternalStaff",
        }, expires: DateTime.UtcNow.AddSeconds(3));
        var listener = await Connect(Dev, token, webSockets: true);
        var closed = new TaskCompletionSource();
        listener.Connection.Closed += _ => { closed.TrySetResult(); return System.Threading.Tasks.Task.CompletedTask; };
        Assert.Equal(HubConnectionState.Connected, listener.Connection.State);
        Assert.Same(closed.Task, await System.Threading.Tasks.Task.WhenAny(closed.Task, System.Threading.Tasks.Task.Delay(TimeSpan.FromSeconds(20))));
    }

    // ---- fixtures and helpers ----

    private static class CrmHubEventsNames
    {
        public const string ConversationUpdated = "conversationUpdated";
        public const string MessageCreated = "messageCreated";
        public const string MessageStatusChanged = "messageStatusChanged";
        public const string NotificationCreated = "notificationCreated";
    }

    private sealed class Listener
    {
        private readonly ConcurrentQueue<(string Method, JsonElement Payload)> _events = new();
        private readonly SemaphoreSlim _arrived = new(0);

        public Listener(HubConnection connection)
        {
            Connection = connection;
            foreach (var method in new[] { CrmHubEventsNames.ConversationUpdated, CrmHubEventsNames.MessageCreated,
                         CrmHubEventsNames.MessageStatusChanged, CrmHubEventsNames.NotificationCreated })
            {
                connection.On<JsonElement>(method, payload =>
                {
                    _events.Enqueue((method, payload.Clone()));
                    _arrived.Release();
                });
            }
        }

        public HubConnection Connection { get; }

        public IReadOnlyList<(string Method, JsonElement Payload)> All => _events.ToList();

        /// <summary>The first <paramref name="method"/> event about <paramref name="id"/> (and matching), within the wait.</summary>
        public async Task<JsonElement> Next(string method, Guid id, Func<JsonElement, bool>? match = null)
        {
            var until = DateTime.UtcNow + Wait;
            while (true)
            {
                foreach (var (m, payload) in _events)
                {
                    if (m == method && payload.GetRawText().Contains(id.ToString()) && (match?.Invoke(payload) ?? true)) return payload;
                }
                var left = until - DateTime.UtcNow;
                if (left <= TimeSpan.Zero || !await _arrived.WaitAsync(left))
                {
                    throw new Xunit.Sdk.XunitException($"No {method} about {id}; got: {string.Join(" | ", _events.Select(e => $"{e.Method} {e.Payload.GetRawText()}"))}");
                }
            }
        }
    }

    private async Task<Listener> Connect(string tenant, string token, bool webSockets)
    {
        var server = _api.Server;
        HubConnection connection;
        if (webSockets)
        {
            // As a browser connects: the token in the query string (no headers on a WebSocket).
            var url = new Uri(server.BaseAddress, $"hubs/crm?tenant={tenant}&access_token={Uri.EscapeDataString(token)}");
            connection = new HubConnectionBuilder().WithUrl(url, o =>
            {
                o.Transports = HttpTransportType.WebSockets;
                o.SkipNegotiation = true;
                o.WebSocketFactory = (context, ct) => new ValueTask<System.Net.WebSockets.WebSocket>(server.CreateWebSocketClient().ConnectAsync(context.Uri, ct));
            }).Build();
        }
        else
        {
            connection = new HubConnectionBuilder().WithUrl(new Uri(server.BaseAddress, $"hubs/crm?tenant={tenant}"), o =>
            {
                o.Transports = HttpTransportType.LongPolling;
                o.HttpMessageHandlerFactory = _ => server.CreateHandler();
                o.AccessTokenProvider = () => System.Threading.Tasks.Task.FromResult<string?>(token);
            }).Build();
        }
        var listener = new Listener(connection);
        await connection.StartAsync();
        _connections.Add(connection);
        return listener;
    }

    private Task<HttpResponseMessage> Negotiate(string? tenant, string? token)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/hubs/crm/negotiate?negotiateVersion=1{(tenant is null ? "" : $"&tenant={tenant}")}");
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> NegotiateWithApiKey(string tenant)
    {
        using var created = await Send(HttpMethod.Post, Dev, "ApiKeys/v1", _api.Token(userId: Manager, roles: "CRM.Admin"),
            new { name = "a6 key", scopes = new[] { "leads:create" } });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var request = new HttpRequestMessage(HttpMethod.Post, $"/hubs/crm/negotiate?negotiateVersion=1&tenant={tenant}");
        request.Headers.Add("X-Api-Key", (await Json(created)).RootElement.GetProperty("key").GetString());
        return await _client.SendAsync(request);
    }

    private Task<Guid> Channel(string tenant) => _api.WithDb(tenant, async db =>
    {
        var account = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = ChannelType.Sandbox, Name = ChannelPrefix + "sandbox", CreatedBy = "0" };
        db.Add(account);
        await db.SaveChangesAsync();
        return account.Id;
    });

    private async Task<Guid> Conversation(string tenant, string? owner, int unread, DateTime? due = null)
    {
        var channel = await Channel(tenant);
        return await _api.WithDb(tenant, async db =>
        {
            var at = DateTime.UtcNow.AddMinutes(-20);
            var conversation = new Conversation
            {
                Id = Guid.NewGuid(), ChannelAccountId = channel, ExternalThreadId = Guid.NewGuid().ToString("N"), CustomerHandle = "a6-customer",
                Status = ConversationStatus.Open, OwnerId = owner, UnreadCount = unread, FirstInboundAt = at, LastMessageAt = at,
                FirstResponseDueAt = due ?? DateTime.UtcNow.AddHours(1), CreatedBy = "0",
            };
            db.Add(conversation);
            await db.SaveChangesAsync();
            return conversation.Id;
        });
    }

    private async System.Threading.Tasks.Task Post(string userId, string path, object? body = null)
    {
        using var response = await Send(HttpMethod.Post, Dev, path, _api.Token(userId: userId), body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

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
