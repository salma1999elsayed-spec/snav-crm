using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CRM.Conversations;
using CRM.Conversations.Facebook;
using CRM.Conversations.Meta;
using CRM.Webhooks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with the Facebook Meta app configured and its Graph API replaced by <see cref="FakeGraphApi"/>.</summary>
public sealed class FacebookApiFactory : CrmApiFactory
{
    public const string AppSecret = "test-facebook-app-secret-0123456789";
    public const string VerifyToken = "test-facebook-verify-token";
    public const string GraphBase = "https://graph.facebook.test";

    public FakeGraphApi Graph { get; } = new();

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Facebook__AppSecret"] = AppSecret,
        ["Facebook__VerifyToken"] = VerifyToken,
        ["Facebook__GraphBaseUrl"] = GraphBase,
        ["Facebook__ApiVersion"] = "v21.0",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddHttpClient(FacebookChannelProvider.HttpClientName)
            .ConfigurePrimaryHttpMessageHandler(() => Graph));
    }
}

/// <summary>
/// Facebook Messenger: Meta's callback (verification, X-Hub-Signature-256), routing by the receiving Page id across
/// workspaces, Messenger events normalized into conversations (text, attachments, stickers, postbacks; echoes and
/// receipts skipped), replies to the PSID as standard-window RESPONSE messages, health checks, and the one connected
/// channel per Page. Test channels are "t-fb …", removed before and after every test, in both dev tenants.
/// </summary>
public sealed class FacebookTests : IClassFixture<FacebookApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-fb ";
    private const string Token = "EAAG-page-token-0001";

    private readonly FacebookApiFactory _api;
    private readonly HttpClient _client;

    public FacebookTests(FacebookApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public Task InitializeAsync()
    {
        _api.Graph.Reset();
        return RemoveTestRows();
    }

    public Task DisposeAsync() => RemoveTestRows();

    private async Task RemoveTestRows()
    {
        foreach (var tenant in new[] { Dev, Dev2 })
        {
            await _api.WithDb(tenant, async db =>
            {
                var accounts = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(Prefix)).ToListAsync();
                var ids = accounts.Select(a => a.Id).ToList();
                db.RemoveRange(await db.Set<WebhookDelivery>().Where(d => ids.Contains(d.EndpointId)).ToListAsync());
                db.RemoveRange(await db.Set<ConversationMessage>().Where(m => ids.Contains(m.ChannelAccountId)).ToListAsync());
                db.RemoveRange(await db.Set<Conversation>().Where(c => ids.Contains(c.ChannelAccountId)).ToListAsync());
                await db.SaveChangesAsync();
                db.RemoveRange(accounts);
                return await db.SaveChangesAsync();
            });
        }
    }

    [Fact]
    public async Task Callback_verification_and_the_signature_are_checked_and_only_page_deliveries_are_read()
    {
        using (var ok = await _client.GetAsync($"/api/webhooks/facebook?hub.mode=subscribe&hub.verify_token={FacebookApiFactory.VerifyToken}&hub.challenge=991"))
        {
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
            Assert.Equal("991", await ok.Content.ReadAsStringAsync());
        }
        using (var refused = await _client.GetAsync("/api/webhooks/facebook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1"))
        {
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }

        var channel = await NewChannel(Dev);
        var payload = Delivery(channel.PageId, Psid(), Event(Mid(), "Hello"));
        foreach (var signature in new[] { null, "sha256=" + new string('0', 64), MetaSignature.Compute("other-app", Encoding.UTF8.GetBytes(payload)) })
        {
            using var response = await Post(payload, signature, sign: false);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
        using (var instagram = await Post("""{"object":"instagram","entry":[]}"""))
        {
            Assert.Equal(HttpStatusCode.BadRequest, instagram.StatusCode);
        }
        Assert.Empty(await Messages(channel));
        using var accepted = await Post(payload);
        Assert.Equal(1, (await Json(accepted)).RootElement.GetProperty("recorded").GetInt32());
    }

    [Fact]
    public async Task Messages_are_routed_by_page_id_and_text_attachments_stickers_and_postbacks_are_kept_but_echoes_are_not()
    {
        var a = await NewChannel(Dev);
        var b = await NewChannel(Dev2);
        var psid = Psid();
        var mid = Mid();
        var payload = $$"""
            {"object":"page","entry":[
              {"id":"{{a.PageId}}","time":{{Ms(DateTime.UtcNow)}},"messaging":[
                {{Event($"{mid}-1", "Do the sneakers run small?", psid, a.PageId)}},
                {"sender":{"id":"{{psid}}"},"recipient":{"id":"{{a.PageId}}"},"timestamp":{{Ms(DateTime.UtcNow.AddSeconds(-50))}},
                 "message":{"mid":"{{mid}}-2","text":"Like this","attachments":[{"type":"image","payload":{"url":"https://x.test/a.jpg"} }]} },
                {"sender":{"id":"{{psid}}"},"recipient":{"id":"{{a.PageId}}"},"timestamp":{{Ms(DateTime.UtcNow.AddSeconds(-40))}},
                 "message":{"mid":"{{mid}}-3","sticker_id":369239263222822,"attachments":[{"type":"image","payload":{"sticker_id":369239263222822} }]} },
                {"sender":{"id":"{{psid}}"},"recipient":{"id":"{{a.PageId}}"},"timestamp":{{Ms(DateTime.UtcNow.AddSeconds(-30))}},
                 "postback":{"mid":"{{mid}}-4","title":"Track my order","payload":"TRACK"} },
                {"sender":{"id":"{{a.PageId}}"},"recipient":{"id":"{{psid}}"},"timestamp":{{Ms(DateTime.UtcNow.AddSeconds(-20))}},
                 "message":{"mid":"{{mid}}-echo","is_echo":true,"text":"Our own reply"} },
                {"sender":{"id":"{{psid}}"},"recipient":{"id":"{{a.PageId}}"},"timestamp":{{Ms(DateTime.UtcNow)}},"read":{"watermark":1} }
              ]},
              {"id":"{{b.PageId}}","time":{{Ms(DateTime.UtcNow)}},"messaging":[{{Event($"{mid}-b", "For page B", Psid(), b.PageId)}}]}
            ]}
            """;
        using (var response = await Post(payload))
        {
            Assert.Equal(2, (await Json(response)).RootElement.GetProperty("recorded").GetInt32());
        }
        var messages = (await Messages(a)).OrderBy(m => m.ExternalMessageId).ToList();
        Assert.Equal(new[] { "Do the sneakers run small?", "Like this\n[image]", "[image]", "Track my order" }, messages.Select(m => m.Body));
        Assert.All(messages, m => Assert.Equal((MessageDirection.Inbound, psid), (m.Direction, m.SenderHandle)));
        Assert.Equal(new[] { "For page B" }, (await Messages(b)).Select(m => m.Body));
        Assert.Equal(Dev2, (await Messages(b))[0].TenantId);
        var conversation = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == a.Id));
        Assert.Equal((psid, psid, (string?)null), (conversation.ExternalThreadId, conversation.CustomerHandle, conversation.CustomerDisplayName));
        var delivery = await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().AsNoTracking().SingleAsync(d => d.EndpointId == a.Id));
        Assert.Equal(WebhookProviders.Facebook, delivery.Provider);
    }

    [Fact]
    public async Task A_reply_is_a_response_to_the_psid_with_the_page_token_and_the_window_and_length_are_kept()
    {
        var channel = await NewChannel(Dev);
        var psid = Psid();
        var conversationId = await Inbound(channel, psid);
        _api.Graph.Reset();
        _api.Graph.Respond = _ => FakeGraphApi.Json(HttpStatusCode.OK, $$"""{"recipient_id":"{{psid}}","message_id":"m_out_0001"}""");

        var reply = await Reply(conversationId, "Yes, they run half a size small.");
        Assert.Equal("Sent", reply.GetProperty("deliveryStatus").GetString());
        var call = Assert.Single(_api.Graph.Calls);
        Assert.Equal((HttpMethod.Post, $"{FacebookApiFactory.GraphBase}/v21.0/{channel.PageId}/messages", Token), (call.Method, call.Url, call.Bearer));
        var sent = JsonDocument.Parse(call.Body!).RootElement;
        Assert.Equal((psid, "RESPONSE", "Yes, they run half a size small."), (sent.GetProperty("recipient").GetProperty("id").GetString(),
            sent.GetProperty("messaging_type").GetString(), sent.GetProperty("message").GetProperty("text").GetString()));
        var stored = await _api.WithDb(Dev, db => db.Set<ConversationMessage>().AsNoTracking()
            .SingleAsync(m => m.ConversationId == conversationId && m.Direction == MessageDirection.Outbound));
        Assert.Equal("m_out_0001", stored.ExternalMessageId);

        _api.Graph.Reset();
        var tooLong = await Reply(conversationId, new string('x', FacebookChannelProvider.MaxTextLength + 1));
        Assert.Equal(("Failed", JsonValueKind.Null), (tooLong.GetProperty("deliveryStatus").GetString(), tooLong.GetProperty("nextAttemptAt").ValueKind));
        await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == conversationId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.LastInboundAt, DateTime.UtcNow.AddHours(-25))));
        var late = await Reply(conversationId, "Following up");
        Assert.StartsWith(MetaMessenger.OutsideWindowError, late.GetProperty("errorMessage").GetString());
        Assert.Empty(_api.Graph.Calls);
    }

    [Fact]
    public async Task Health_check_reads_the_page_and_a_page_is_connected_in_one_workspace_only()
    {
        var channel = await NewChannel(Dev, connect: false);
        _api.Graph.Reset();
        var healthy = await HealthCheck(channel);
        Assert.Equal(("Connected", FacebookChannelProvider.Callback), (healthy.GetProperty("status").GetString(), healthy.GetProperty("callbackUrl").GetString()));
        var call = Assert.Single(_api.Graph.Calls);
        Assert.Equal((HttpMethod.Get, $"{FacebookApiFactory.GraphBase}/v21.0/{channel.PageId}?fields=id,name", Token), (call.Method, call.Url, call.Bearer));

        var other = await NewChannel(Dev2, pageId: channel.PageId, connect: false);
        var refused = await HealthCheck(other);
        Assert.Equal("Error", refused.GetProperty("status").GetString());
        Assert.Contains("already connected to another channel", refused.GetProperty("lastError").GetString());

        foreach (var bad in new[] { "acme.store", "1234/../me", "12" })
        {
            using var invalid = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1", Dev, new { channelType = "Facebook", name = Prefix + "bad", externalAccountId = bad });
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            Assert.True((await Json(invalid)).RootElement.GetProperty("errors").TryGetProperty("externalAccountId", out _));
        }
    }

    // ---- helpers ----

    private sealed record Channel(Guid Id, string Tenant, string PageId);

    private string Admin(string tenant) => _api.Token(tenant, userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    private async Task<Channel> NewChannel(string tenant, string? pageId = null, bool connect = true)
    {
        pageId ??= "1" + RandomDigits(14);
        using var created = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Channels/v1", tenant,
            new { channelType = "Facebook", name = Prefix + pageId + "-" + tenant[..4], externalAccountId = pageId, credentials = Token, firstResponseSlaMinutes = 15 });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var channel = new Channel((await Json(created)).RootElement.GetProperty("id").GetGuid(), tenant, pageId);
        if (connect) Assert.Equal("Connected", (await HealthCheck(channel)).GetProperty("status").GetString());
        return channel;
    }

    private async Task<JsonElement> HealthCheck(Channel channel)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{channel.Tenant}/CRM/Channels/v1/{channel.Id}/health-check", channel.Tenant, new { });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    private async Task<Guid> Inbound(Channel channel, string psid)
    {
        using var response = await Post(Delivery(channel.PageId, psid, Event(Mid(), "Hello", psid, channel.PageId)));
        Assert.Equal(1, (await Json(response)).RootElement.GetProperty("recorded").GetInt32());
        return await _api.WithDb(channel.Tenant, db => db.Set<Conversation>().Where(c => c.ChannelAccountId == channel.Id).Select(c => c.Id).SingleAsync());
    }

    private static string Delivery(string pageId, string psid, string messagingEvent) =>
        $$"""{"object":"page","entry":[{"id":"{{pageId}}","time":{{Ms(DateTime.UtcNow)}},"messaging":[{{messagingEvent}}]}]}""";

    private static string Event(string mid, string text, string? psid = null, string? pageId = null) =>
        $$"""{"sender":{"id":"{{psid ?? Psid()}}"},"recipient":{"id":"{{pageId ?? "0"}}"},"timestamp":{{Ms(DateTime.UtcNow.AddMinutes(-1))}},"message":{"mid":"{{mid}}","text":"{{text}}"} }""";

    private async Task<JsonElement> Reply(Guid conversationId, string text)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversationId}/replies", Dev, new { text });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    private async Task<HttpResponseMessage> Post(string payload, string? signature = null, bool sign = true)
    {
        var bytes = Encoding.UTF8.GetBytes(payload);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/webhooks/facebook") { Content = new ByteArrayContent(bytes) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        var header = sign ? MetaSignature.Compute(FacebookApiFactory.AppSecret, bytes) : signature;
        if (header is not null) request.Headers.Add(MetaSignature.Header, header);
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string tenant, object? body = null)
    {
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Admin(tenant));
        if (body is not null) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private Task<List<ConversationMessage>> Messages(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ChannelAccountId == channel.Id).ToListAsync());

    private static async Task<JsonDocument> Json(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static string Psid() => "7" + RandomDigits(15);

    private static string Mid() => "m_" + Guid.NewGuid().ToString("N");

    private static string RandomDigits(int count) =>
        string.Concat(Enumerable.Range(0, count).Select(_ => RandomNumberGenerator.GetInt32(10).ToString(CultureInfo.InvariantCulture)));

    private static string Ms(DateTime at) =>
        new DateTimeOffset(DateTime.SpecifyKind(at, DateTimeKind.Utc)).ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture);
}
