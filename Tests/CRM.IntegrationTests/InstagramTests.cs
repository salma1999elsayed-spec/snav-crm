using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CRM.Conversations;
using CRM.Conversations.Instagram;
using CRM.Conversations.Meta;
using CRM.Webhooks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with the Instagram Meta app configured and its Graph API replaced by <see cref="FakeGraphApi"/>.</summary>
public sealed class InstagramApiFactory : CrmApiFactory
{
    public const string AppSecret = "test-instagram-app-secret-0123456789";
    public const string VerifyToken = "test-instagram-verify-token";
    public const string GraphBase = "https://graph.instagram.test";

    public FakeGraphApi Graph { get; } = new();

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Instagram__AppSecret"] = AppSecret,
        ["Instagram__VerifyToken"] = VerifyToken,
        ["Instagram__GraphBaseUrl"] = GraphBase,
        ["Instagram__ApiVersion"] = "v21.0",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddHttpClient(InstagramChannelProvider.HttpClientName)
            .ConfigurePrimaryHttpMessageHandler(() => Graph));
    }
}

/// <summary>Only the WhatsApp section set: Instagram uses the same Meta app's secrets.</summary>
public sealed class SharedMetaAppFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["WhatsApp__AppSecret"] = "shared-meta-app-secret",
        ["WhatsApp__VerifyToken"] = "shared-meta-verify-token",
    };
}

/// <summary>
/// Omnichannel step A10: Instagram messaging. Meta's callback (verification, X-Hub-Signature-256), routing by the
/// receiving Instagram account id across workspaces, recorded Meta payloads (Fixtures/Instagram) normalized into
/// conversations (echoes and receipts skipped), replies through the (fake) Graph API within the 24-hour window, health
/// checks and channel admin rules. Test channels are "t-ig …", removed before and after every test, in both dev tenants.
/// </summary>
public sealed class InstagramTests : IClassFixture<InstagramApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-ig ";
    private const string Token = "IGAA-test-token-0001";

    private readonly InstagramApiFactory _api;
    private readonly HttpClient _client;

    public InstagramTests(InstagramApiFactory api)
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

    // ---- the callback ----

    [Fact]
    public async Task Callback_verification_answers_the_challenge_only_for_the_verify_token_and_can_share_the_whatsapp_app()
    {
        using (var ok = await _client.GetAsync($"/api/webhooks/instagram?hub.mode=subscribe&hub.verify_token={InstagramApiFactory.VerifyToken}&hub.challenge=4412091"))
        {
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
            Assert.Equal("4412091", await ok.Content.ReadAsStringAsync());
        }
        foreach (var query in new[]
                 {
                     "hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1",
                     $"hub.mode=unsubscribe&hub.verify_token={InstagramApiFactory.VerifyToken}&hub.challenge=1",
                 })
        {
            using var refused = await _client.GetAsync($"/api/webhooks/instagram?{query}");
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }
        // The WhatsApp callback is not configured in this host: its secrets are not Instagram's.
        using (var whatsApp = await _client.GetAsync($"/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token={InstagramApiFactory.VerifyToken}&hub.challenge=1"))
        {
            Assert.Equal(HttpStatusCode.NotFound, whatsApp.StatusCode);
        }

        // Not configured at all: 404.
        using (var plain = new CrmApiFactory())
        using (var missing = await plain.CreateClient().GetAsync("/api/webhooks/instagram?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1"))
        {
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        }

        // Only the WhatsApp section set: Instagram uses the same Meta app's verify token and secret.
        using var shared = new SharedMetaAppFactory();
        var sharedClient = shared.CreateClient();
        using (var verified = await sharedClient.GetAsync("/api/webhooks/instagram?hub.mode=subscribe&hub.verify_token=shared-meta-verify-token&hub.challenge=77"))
        {
            Assert.Equal("77", await verified.Content.ReadAsStringAsync());
        }
        var body = """{"object":"instagram","entry":[]}""";
        using var signedPost = new StringContent(body, Encoding.UTF8, "application/json");
        signedPost.Headers.Add(MetaSignature.Header, MetaSignature.Compute("shared-meta-app-secret", Encoding.UTF8.GetBytes(body)));
        using var accepted = await sharedClient.PostAsync("/api/webhooks/instagram", signedPost);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
    }

    [Fact]
    public async Task The_signature_is_checked_before_anything_is_read_or_recorded()
    {
        var channel = await NewChannel(Dev);
        var payload = Fixture("inbound-mixed", channel.AccountId, Igsid(), Mid());
        var bytes = Encoding.UTF8.GetBytes(payload);
        foreach (var (signature, title) in new (string?, string)[]
                 {
                     (null, "MissingSignature"),
                     ("sha256=" + new string('0', 64), "InvalidSignature"),
                     (MetaSignature.Compute("whatsapp-or-other-app-secret", bytes), "InvalidSignature"),
                     (MetaSignature.Compute(InstagramApiFactory.AppSecret, Encoding.UTF8.GetBytes(payload + " ")), "InvalidSignature"),
                 })
        {
            using var response = await Post(payload, signature, sign: false);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal(title, (await Json(response)).RootElement.GetProperty("title").GetString());
        }
        using (var notInstagram = await Post("""{"object":"page","entry":[]}"""))
        {
            Assert.Equal(HttpStatusCode.BadRequest, notInstagram.StatusCode);
        }
        Assert.Equal(0, await Deliveries(channel));
        using var accepted = await Post(payload);
        Assert.Equal(1, (await Json(accepted)).RootElement.GetProperty("recorded").GetInt32());
    }

    // ---- routing ----

    [Fact]
    public async Task Each_account_id_goes_to_its_connected_channel_in_its_own_workspace_whatever_the_payload_says()
    {
        var a = await NewChannel(Dev);
        var b = await NewChannel(Dev2);
        var notConnected = await NewChannel(Dev, connect: false);
        var payload = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Instagram", "two-accounts.json"))
            .Replace("{{IG_A}}", a.AccountId).Replace("{{IG_B}}", b.AccountId).Replace("{{IG_C}}", notConnected.AccountId)
            .Replace("{{IGSID}}", Igsid()).Replace("{{MID}}", Mid()).Replace("{{TIME_MS}}", Ms(DateTime.UtcNow.AddMinutes(-1)))
            .Replace("{{FAKE_TENANT}}", Dev);

        using var response = await Post(payload);
        var counts = (await Json(response)).RootElement;
        Assert.Equal((2, 1), (counts.GetProperty("recorded").GetInt32(), counts.GetProperty("unrouted").GetInt32()));
        Assert.Equal(new[] { "For account A" }, (await Messages(a)).Select(m => m.Body));
        Assert.Equal(new[] { "For account B" }, (await Messages(b)).Select(m => m.Body));
        Assert.Equal(Dev2, (await Messages(b))[0].TenantId);
        Assert.Empty(await Messages(notConnected));
        var deliveryB = await _api.WithDb(Dev2, db => db.Set<WebhookDelivery>().AsNoTracking().SingleAsync(d => d.EndpointId == b.Id));
        Assert.Equal(WebhookProviders.Instagram, deliveryB.Provider);
        Assert.DoesNotContain(a.AccountId, deliveryB.Payload);
    }

    // ---- inbound ----

    [Fact]
    public async Task Dms_attachments_story_mentions_and_postbacks_are_stored_once_by_mid_and_echoes_and_receipts_are_not()
    {
        var channel = await NewChannel(Dev);
        var igsid = Igsid();
        var mid = Mid();
        var sentAt = DateTime.UtcNow.AddMinutes(-3);
        sentAt = new DateTime(sentAt.Ticks - sentAt.Ticks % TimeSpan.TicksPerMillisecond, DateTimeKind.Utc);
        var payload = Fixture("inbound-mixed", channel.AccountId, igsid, mid, sentAt);

        using (var response = await Post(payload))
        {
            Assert.Equal(1, (await Json(response)).RootElement.GetProperty("recorded").GetInt32());
        }
        var messages = (await Messages(channel)).OrderBy(m => m.ExternalMessageId).ToList();
        Assert.Equal(new[] { $"{mid}-1", $"{mid}-2", $"{mid}-3", $"{mid}-4", $"{mid}-5" }, messages.Select(m => m.ExternalMessageId));
        Assert.Equal(new[] { "Hi! Do you have the blue jacket in size M?", "This one\n[image]", "[story mention]", "Track my order", "[reel]" },
            messages.Select(m => m.Body)); // not the echo, the deleted message, the reaction or the read receipt
        Assert.All(messages, m => Assert.Equal((MessageDirection.Inbound, igsid, (string?)null, sentAt),
            (m.Direction, m.SenderHandle, m.SenderName, DateTime.SpecifyKind(m.CreatedAt, DateTimeKind.Utc))));
        var conversation = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel.Id));
        Assert.Equal((igsid, igsid, 5), (conversation.ExternalThreadId, conversation.CustomerHandle, conversation.UnreadCount));

        // Meta delivering the same signed request again; another request with the same messages.
        using (var again = await Post(payload))
        {
            Assert.Equal(1, (await Json(again)).RootElement.GetProperty("duplicates").GetInt32());
        }
        using (await Post(payload.Replace("\"entry\"", " \"entry\""))) { }
        Assert.Equal(5, (await Messages(channel)).Count);

        // Only our echo and a read receipt: acknowledged, not recorded.
        using (var receipts = await Post(Fixture("receipts-and-echo", channel.AccountId, igsid, Mid())))
        {
            Assert.Equal(1, (await Json(receipts)).RootElement.GetProperty("ignored").GetInt32());
        }
        Assert.Equal(2, await Deliveries(channel));
    }

    // ---- outbound ----

    [Fact]
    public async Task A_reply_within_24_hours_is_sent_to_the_igsid_with_the_channels_token()
    {
        var channel = await NewChannel(Dev);
        var igsid = Igsid();
        var conversationId = await Inbound(channel, igsid);
        _api.Graph.Reset();
        _api.Graph.Respond = _ => FakeGraphApi.Json(HttpStatusCode.OK, $$"""{"recipient_id":"{{igsid}}","message_id":"aWdfZAG-out-0001"}""");

        var reply = await Reply(conversationId, "Yes, size M is in stock.");
        Assert.Equal("Sent", reply.GetProperty("deliveryStatus").GetString());
        var call = Assert.Single(_api.Graph.Calls);
        Assert.Equal((HttpMethod.Post, $"{InstagramApiFactory.GraphBase}/v21.0/{channel.AccountId}/messages", Token), (call.Method, call.Url, call.Bearer));
        var sent = JsonDocument.Parse(call.Body!).RootElement;
        Assert.Equal((igsid, "Yes, size M is in stock."),
            (sent.GetProperty("recipient").GetProperty("id").GetString(), sent.GetProperty("message").GetProperty("text").GetString()));
        var stored = await _api.WithDb(Dev, db => db.Set<ConversationMessage>().AsNoTracking()
            .SingleAsync(m => m.ConversationId == conversationId && m.Direction == MessageDirection.Outbound));
        Assert.Equal("aWdfZAG-out-0001", stored.ExternalMessageId);
    }

    [Fact]
    public async Task Outside_the_window_or_refused_for_good_a_reply_is_not_retried_but_throttling_is()
    {
        var channel = await NewChannel(Dev);
        var conversationId = await Inbound(channel, Igsid());

        await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == conversationId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.LastInboundAt, DateTime.UtcNow.AddHours(-25))));
        _api.Graph.Reset();
        var late = await Reply(conversationId, "Following up");
        Assert.StartsWith(InstagramChannelProvider.OutsideWindowError, late.GetProperty("errorMessage").GetString());
        Assert.Equal(JsonValueKind.Null, late.GetProperty("nextAttemptAt").ValueKind);
        Assert.Empty(_api.Graph.Calls);

        await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == conversationId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.LastInboundAt, DateTime.UtcNow.AddMinutes(-5))));
        var tooLong = await Reply(conversationId, new string('x', InstagramChannelProvider.MaxTextLength + 1));
        Assert.Equal(("Failed", JsonValueKind.Null), (tooLong.GetProperty("deliveryStatus").GetString(), tooLong.GetProperty("nextAttemptAt").ValueKind));
        Assert.Empty(_api.Graph.Calls);

        foreach (var (status, code, subcode, message, retried, startsWith) in new[]
                 {
                     (HttpStatusCode.BadRequest, 10, (int?)2534022, "This message is sent outside of allowed window.", false, InstagramChannelProvider.OutsideWindowError),
                     (HttpStatusCode.BadRequest, 100, (int?)2018001, "No matching user found", false, "Instagram refused it: No matching user found"),
                     (HttpStatusCode.BadRequest, 190, (int?)null, "Invalid OAuth access token", false, "Instagram refused it: Invalid OAuth access token"),
                     (HttpStatusCode.BadRequest, 613, (int?)null, "Calls to this api have exceeded the rate limit.", true, "Instagram refused it: Calls to this api"),
                     (HttpStatusCode.InternalServerError, 2, (int?)null, "Service temporarily unavailable", true, "Instagram refused it: Service temporarily"),
                 })
        {
            var sub = subcode is null ? string.Empty : $",\"error_subcode\":{subcode}";
            _api.Graph.Respond = _ => FakeGraphApi.Json(status, $$$"""{"error":{"message":"{{{message}}}","type":"OAuthException","code":{{{code}}}{{{sub}}},"fbtrace_id":"x"}}""");
            var reply = await Reply(conversationId, $"Reply for {code}");
            Assert.Equal("Failed", reply.GetProperty("deliveryStatus").GetString());
            var error = reply.GetProperty("errorMessage").GetString()!;
            Assert.StartsWith(startsWith, error);
            Assert.Contains(subcode is null ? $"(code {code})" : $"(code {code}/{subcode})", error);
            Assert.Equal(retried, reply.GetProperty("nextAttemptAt").ValueKind != JsonValueKind.Null);
        }

        _api.Graph.Respond = _ => throw new TaskCanceledException("timed out");
        var timedOut = await Reply(conversationId, "Reply when Meta is slow");
        Assert.Equal("Instagram did not answer in time.", timedOut.GetProperty("errorMessage").GetString());
        Assert.NotEqual(JsonValueKind.Null, timedOut.GetProperty("nextAttemptAt").ValueKind);
    }

    // ---- channel admin ----

    [Fact]
    public async Task Health_check_reads_the_account_with_the_token_and_the_channel_has_rules_of_its_own()
    {
        var channel = await NewChannel(Dev, connect: false);
        _api.Graph.Reset();
        var healthy = await HealthCheck(channel);
        Assert.Equal(("Connected", InstagramChannelProvider.Callback), (healthy.GetProperty("status").GetString(), healthy.GetProperty("callbackUrl").GetString()));
        var call = Assert.Single(_api.Graph.Calls);
        Assert.Equal((HttpMethod.Get, $"{InstagramApiFactory.GraphBase}/v21.0/{channel.AccountId}?fields=id,username", Token), (call.Method, call.Url, call.Bearer));

        _api.Graph.Respond = _ => FakeGraphApi.Json(HttpStatusCode.BadRequest,
            """{"error":{"message":"Error validating access token: Session has expired.","type":"OAuthException","code":190,"error_subcode":463}}""");
        var expired = await HealthCheck(channel);
        Assert.Equal(("Error", "Instagram refused it: Error validating access token: Session has expired. (code 190/463)."),
            (expired.GetProperty("status").GetString(), expired.GetProperty("lastError").GetString()));

        // Another workspace cannot connect an account that is connected here.
        _api.Graph.Reset();
        Assert.Equal("Connected", (await HealthCheck(channel)).GetProperty("status").GetString());
        var other = await NewChannel(Dev2, accountId: channel.AccountId, connect: false);
        var refused = await HealthCheck(other);
        Assert.Equal("Error", refused.GetProperty("status").GetString());
        Assert.Contains("already connected to another channel", refused.GetProperty("lastError").GetString());

        // A new account id is not connected until checked; no token is not even asked.
        using (var changed = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", Dev, new { externalAccountId = AccountId() }))
        {
            Assert.Equal("Disconnected", (await Json(changed)).RootElement.GetProperty("status").GetString());
        }
        using (await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", Dev, new { clearCredentials = true })) { }
        _api.Graph.Reset();
        Assert.Equal("Set the access token (credentials) first.", (await HealthCheck(channel)).GetProperty("lastError").GetString());
        Assert.Empty(_api.Graph.Calls);

        // The account id goes into Graph URLs: digits only; and no workspace webhook endpoint.
        foreach (var bad in new[] { "@acme.store", "1784/../me", "acme" })
        {
            using var invalid = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1", Dev, new { channelType = "Instagram", name = Prefix + "bad", externalAccountId = bad });
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            Assert.True((await Json(invalid)).RootElement.GetProperty("errors").TryGetProperty("externalAccountId", out _));
        }
        using var registered = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Webhooks/v1", Dev, new { name = Prefix + "endpoint", provider = "sandbox" });
        var endpointId = (await Json(registered)).RootElement.GetProperty("endpoint").GetProperty("id").GetString();
        try
        {
            using var link = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", Dev, new { webhookEndpointId = endpointId });
            Assert.Equal(HttpStatusCode.BadRequest, link.StatusCode);
            Assert.Contains(InstagramChannelProvider.Callback, (await Json(link)).RootElement.GetProperty("errors").GetProperty("webhookEndpointId")[0].GetString());
        }
        finally
        {
            (await Send(HttpMethod.Delete, $"/api/{Dev}/CRM/Webhooks/v1/{endpointId}", Dev)).Dispose();
        }
    }

    // ---- helpers ----

    private sealed record Channel(Guid Id, string Tenant, string AccountId);

    private string Admin(string tenant) => _api.Token(tenant, userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    private async Task<Channel> NewChannel(string tenant, string? accountId = null, bool connect = true)
    {
        accountId ??= AccountId();
        using var created = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Channels/v1", tenant,
            new { channelType = "Instagram", name = Prefix + accountId + "-" + tenant[..4], externalAccountId = accountId, credentials = Token, firstResponseSlaMinutes = 30 });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var channel = new Channel((await Json(created)).RootElement.GetProperty("id").GetGuid(), tenant, accountId);
        if (connect) Assert.Equal("Connected", (await HealthCheck(channel)).GetProperty("status").GetString());
        return channel;
    }

    private async Task<JsonElement> HealthCheck(Channel channel)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{channel.Tenant}/CRM/Channels/v1/{channel.Id}/health-check", channel.Tenant, new { });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    private async Task<Guid> Inbound(Channel channel, string igsid)
    {
        var payload = $$$"""{"object":"instagram","entry":[{"time":{{{Ms(DateTime.UtcNow)}}},"id":"{{{channel.AccountId}}}","messaging":[{"sender":{"id":"{{{igsid}}}"},"recipient":{"id":"{{{channel.AccountId}}}"},"timestamp":{{{Ms(DateTime.UtcNow.AddSeconds(-10))}}},"message":{"mid":"{{{Mid()}}}","text":"Hello"}}]}]}""";
        using var response = await Post(payload);
        Assert.Equal(1, (await Json(response)).RootElement.GetProperty("recorded").GetInt32());
        return await _api.WithDb(channel.Tenant, db => db.Set<Conversation>().Where(c => c.ChannelAccountId == channel.Id).Select(c => c.Id).SingleAsync());
    }

    private async Task<JsonElement> Reply(Guid conversationId, string text)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversationId}/replies", Dev, new { text });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    private async Task<HttpResponseMessage> Post(string payload, string? signature = null, bool sign = true)
    {
        var bytes = Encoding.UTF8.GetBytes(payload);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/webhooks/instagram") { Content = new ByteArrayContent(bytes) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        var header = sign ? MetaSignature.Compute(InstagramApiFactory.AppSecret, bytes) : signature;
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

    private Task<int> Deliveries(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == channel.Id));

    private Task<List<ConversationMessage>> Messages(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ChannelAccountId == channel.Id).ToListAsync());

    private static string Fixture(string name, string accountId, string igsid, string mid, DateTime? at = null) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Instagram", name + ".json"))
            .Replace("{{IG_ID}}", accountId).Replace("{{IGSID}}", igsid).Replace("{{MID}}", mid)
            .Replace("{{TIME_MS}}", Ms(at ?? DateTime.UtcNow.AddMinutes(-1)));

    private static async Task<JsonDocument> Json(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static string AccountId() => "1784" + RandomDigits(13);

    private static string Igsid() => "6" + RandomDigits(15);

    private static string Mid() => "aWdfZAG" + Guid.NewGuid().ToString("N");

    private static string RandomDigits(int count) =>
        string.Concat(Enumerable.Range(0, count).Select(_ => RandomNumberGenerator.GetInt32(10).ToString(CultureInfo.InvariantCulture)));

    private static string Ms(DateTime at) =>
        new DateTimeOffset(DateTime.SpecifyKind(at, DateTimeKind.Utc)).ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture);
}
