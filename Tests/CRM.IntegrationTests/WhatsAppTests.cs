using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CRM.Conversations;
using CRM.Conversations.Meta;
using CRM.Conversations.WhatsApp;
using CRM.Webhooks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// A fake Graph API: records each request (method, URL, bearer token, body) and answers with <see cref="Respond"/>
/// (by default: a phone number for GET, a sent message for POST).
/// </summary>
public sealed class FakeGraphApi : HttpMessageHandler
{
    public sealed record Call(HttpMethod Method, string Url, string? Bearer, string? Body);

    private readonly List<Call> _calls = new();

    public Func<HttpRequestMessage, HttpResponseMessage>? Respond { get; set; }

    public IReadOnlyList<Call> Calls { get { lock (_calls) return _calls.ToList(); } }

    public void Reset()
    {
        lock (_calls) _calls.Clear();
        Respond = null;
    }

    public static HttpResponseMessage Json(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
        lock (_calls) _calls.Add(new Call(request.Method, request.RequestUri!.ToString(), request.Headers.Authorization?.Parameter, body));
        if (Respond is { } respond) return respond(request);
        return request.Method == HttpMethod.Get
            ? Json(HttpStatusCode.OK, """{"verified_name":"MyCRM Test","display_phone_number":"+1 555-078-3881","quality_rating":"GREEN","id":"1"}""")
            : Json(HttpStatusCode.OK, $$"""{"messaging_product":"whatsapp","contacts":[{"input":"x","wa_id":"x"}],"messages":[{"id":"wamid.OUT-{{Guid.NewGuid():N}}"}]}""");
    }
}

/// <summary>The API with the platform's Meta app configured and the Graph API replaced by <see cref="FakeGraphApi"/>.</summary>
public sealed class WhatsAppApiFactory : CrmApiFactory
{
    public const string AppSecret = "test-app-secret-0123456789abcdef";
    public const string VerifyToken = "test-verify-token-42";
    public const string GraphBase = "https://graph.test";

    public FakeGraphApi Graph { get; } = new();

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["WhatsApp__AppSecret"] = AppSecret,
        ["WhatsApp__VerifyToken"] = VerifyToken,
        ["WhatsApp__GraphBaseUrl"] = GraphBase,
        ["WhatsApp__ApiVersion"] = "v21.0",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddHttpClient(WhatsAppChannelProvider.HttpClientName)
            .ConfigurePrimaryHttpMessageHandler(() => Graph));
    }
}

/// <summary>
/// Omnichannel step A8: the WhatsApp Cloud API provider. Meta's callback (verification, X-Hub-Signature-256), routing by
/// phone number id across workspaces, recorded Meta payloads (Fixtures/WhatsApp) normalized into conversations, replies
/// through the (fake) Graph API within the 24-hour window, and health checks. Test channels are named "t-wa …" and are
/// removed, with their deliveries, conversations and messages, before and after every test, in both dev tenants.
/// </summary>
public sealed class WhatsAppTests : IClassFixture<WhatsAppApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-wa ";
    private const string Token = "EAAG-test-token-0001";

    private readonly WhatsAppApiFactory _api;
    private readonly HttpClient _client;

    public WhatsAppTests(WhatsAppApiFactory api)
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

    // ---- the callback: verification and signature ----

    [Fact]
    public async Task Callback_verification_answers_the_challenge_only_for_the_verify_token()
    {
        using (var ok = await _client.GetAsync($"/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token={WhatsAppApiFactory.VerifyToken}&hub.challenge=1158201444"))
        {
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
            Assert.Equal("text/plain", ok.Content.Headers.ContentType?.MediaType);
            Assert.Equal("1158201444", await ok.Content.ReadAsStringAsync());
        }
        foreach (var (query, status) in new[]
                 {
                     ("hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=1158201444", HttpStatusCode.Forbidden),
                     ($"hub.mode=subscribe&hub.verify_token={WhatsAppApiFactory.VerifyToken}x&hub.challenge=1", HttpStatusCode.Forbidden),
                     ($"hub.mode=unsubscribe&hub.verify_token={WhatsAppApiFactory.VerifyToken}&hub.challenge=1", HttpStatusCode.Forbidden),
                     ("hub.challenge=1", HttpStatusCode.Forbidden),
                     ($"hub.mode=subscribe&hub.verify_token={WhatsAppApiFactory.VerifyToken}&hub.challenge=%3Cscript%3E", HttpStatusCode.BadRequest),
                 })
        {
            using var refused = await _client.GetAsync($"/api/webhooks/whatsapp?{query}");
            Assert.Equal(status, refused.StatusCode);
            Assert.DoesNotContain("1158201444", await refused.Content.ReadAsStringAsync());
        }

        // Without the Meta app's settings the callback does not exist.
        using var plain = new CrmApiFactory();
        var plainClient = plain.CreateClient();
        using (var missing = await plainClient.GetAsync($"/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token={WhatsAppApiFactory.VerifyToken}&hub.challenge=1"))
        {
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        }
        using var post = new StringContent("{}", Encoding.UTF8, "application/json");
        post.Headers.Add(MetaSignature.Header, MetaSignature.Compute(WhatsAppApiFactory.AppSecret, Encoding.UTF8.GetBytes("{}")));
        using var notConfigured = await plainClient.PostAsync("/api/webhooks/whatsapp", post);
        Assert.Equal(HttpStatusCode.NotFound, notConfigured.StatusCode);
    }

    [Fact]
    public async Task The_signature_is_checked_before_anything_is_read_or_recorded()
    {
        var channel = await NewChannel(Dev);
        var payload = Fixture("inbound-text", channel.Phone, WaId(), Wamid());
        var bytes = Encoding.UTF8.GetBytes(payload);

        foreach (var (signature, title) in new (string?, string)[]
                 {
                     (null, "MissingSignature"),
                     ("sha256=" + new string('0', 64), "InvalidSignature"),
                     (MetaSignature.Compute("another-apps-secret", bytes), "InvalidSignature"),
                     (MetaSignature.Compute(WhatsAppApiFactory.AppSecret, Encoding.UTF8.GetBytes(payload + " ")), "InvalidSignature"),
                     (Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(WhatsAppApiFactory.AppSecret), bytes)), "InvalidSignature"), // no "sha256="
                 })
        {
            using var response = await Post(payload, signature, sign: false);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal(title, (await Json(response)).RootElement.GetProperty("title").GetString());
        }
        // Signed but not a WhatsApp delivery: refused after the signature, nothing recorded.
        using (var unreadable = await Post("""{"object":"page","entry":[]}"""))
        {
            Assert.Equal(HttpStatusCode.BadRequest, unreadable.StatusCode);
        }
        Assert.Equal(0, await Deliveries(channel));

        // The upper-case hex Meta might send is the same signature.
        var upper = "sha256=" + Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(WhatsAppApiFactory.AppSecret), bytes));
        using var accepted = await Post(payload, upper, sign: false);
        Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        Assert.Equal(1, (await Json(accepted)).RootElement.GetProperty("recorded").GetInt32());
        Assert.Equal(1, await Deliveries(channel));
    }

    // ---- routing ----

    [Fact]
    public async Task Each_number_goes_to_its_connected_channel_in_its_own_workspace_whatever_the_payload_says()
    {
        var a = await NewChannel(Dev);
        var b = await NewChannel(Dev2);
        var notConnected = await NewChannel(Dev, connect: false);
        var waId = WaId();
        var wamid = Wamid();
        var payload = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "WhatsApp", "two-numbers.json"))
            .Replace("{{PHONE_A}}", a.Phone).Replace("{{PHONE_B}}", b.Phone).Replace("{{PHONE_C}}", notConnected.Phone)
            .Replace("{{WA_ID}}", waId).Replace("{{WAMID}}", wamid).Replace("{{TIMESTAMP}}", Unix(DateTime.UtcNow.AddMinutes(-1)))
            .Replace("{{FAKE_TENANT}}", Dev); // number B's entry claims the dev workspace: ignored

        using var response = await Post(payload);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var counts = (await Json(response)).RootElement;
        Assert.Equal((2, 0, 1), (counts.GetProperty("recorded").GetInt32(), counts.GetProperty("duplicates").GetInt32(), counts.GetProperty("unrouted").GetInt32()));

        var inA = await Messages(a);
        var inB = await Messages(b);
        Assert.Equal(new[] { "For number A" }, inA.Select(m => m.Body));
        Assert.Equal(new[] { "For number B" }, inB.Select(m => m.Body));
        Assert.Equal(Dev, inA[0].TenantId);
        Assert.Equal(Dev2, inB[0].TenantId);
        Assert.Empty(await Messages(notConnected));

        // Each workspace's delivery holds only its own number's part of Meta's payload.
        var deliveryB = await _api.WithDb(Dev2, db => db.Set<WebhookDelivery>().AsNoTracking().SingleAsync(d => d.EndpointId == b.Id));
        Assert.Equal((WebhookProviders.WhatsApp, WebhookDeliveryStatus.Processed), (deliveryB.Provider, deliveryB.Status));
        Assert.Contains(b.Phone, deliveryB.Payload);
        Assert.DoesNotContain(a.Phone, deliveryB.Payload);
        Assert.DoesNotContain("For a number nobody connected", deliveryB.Payload);
        Assert.Equal(0, await _api.WithDb(Dev, db => db.Set<ConversationMessage>().CountAsync(m => m.Body == "For number B")));
    }

    [Fact]
    public async Task A_number_is_connected_to_one_channel_only_and_a_new_number_must_be_connected_again()
    {
        var first = await NewChannel(Dev);
        var squatter = await NewChannel(Dev2, phone: first.Phone, connect: false);

        // The second workspace's health check passes at Meta, but the number is already connected elsewhere.
        var checkedSquatter = await HealthCheck(squatter);
        Assert.Equal("Error", checkedSquatter.GetProperty("status").GetString());
        Assert.Contains("already connected to another channel", checkedSquatter.GetProperty("lastError").GetString());
        using (var response = await Post(Fixture("inbound-text", first.Phone, WaId(), Wamid())))
        {
            Assert.Equal(1, (await Json(response)).RootElement.GetProperty("recorded").GetInt32());
        }
        Assert.Single(await Messages(first));
        Assert.Empty(await Messages(squatter));

        // Changing the number disconnects the channel until a health check connects the new one.
        var newPhone = PhoneId();
        using (var changed = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{first.Id}", Admin(Dev), new { externalAccountId = newPhone }))
        {
            Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
            Assert.Equal("Disconnected", (await Json(changed)).RootElement.GetProperty("status").GetString());
        }
        using (var lost = await Post(Fixture("inbound-text", newPhone, WaId(), Wamid())))
        {
            Assert.Equal(1, (await Json(lost)).RootElement.GetProperty("unrouted").GetInt32());
        }
        // The old number is free now: the second workspace can connect it.
        Assert.Equal("Connected", (await HealthCheck(squatter)).GetProperty("status").GetString());
    }

    // ---- inbound ----

    [Fact]
    public async Task Text_interactive_button_and_caption_messages_are_stored_once_by_their_wamid()
    {
        var channel = await NewChannel(Dev);
        var waId = WaId();
        var wamid = Wamid();
        var sentAt = TrimToSeconds(DateTime.UtcNow.AddMinutes(-3));
        var payload = Fixture("inbound-mixed", channel.Phone, waId, wamid, sentAt);

        using (var response = await Post(payload))
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
        var messages = await Messages(channel);
        Assert.Equal(new[]
        {
            "Yes, confirm",
            "Tuesday 10:00 — Riyadh office",
            "Damaged box on arrival",
            "[audio]",
            "[document: invoice-1042.pdf]",
            "Stop promotions",
        }, messages.OrderBy(m => m.ExternalMessageId).Select(m => m.Body)); // the reaction is not a message
        Assert.All(messages, m =>
        {
            Assert.Equal((MessageDirection.Inbound, waId, "Omar Haddad"), (m.Direction, m.SenderHandle, m.SenderName));
            Assert.StartsWith(wamid, m.ExternalMessageId);
            Assert.Equal(sentAt, DateTime.SpecifyKind(m.CreatedAt, DateTimeKind.Utc));
        });
        var conversation = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel.Id));
        Assert.Equal((waId, waId, "Omar Haddad", 6), (conversation.ExternalThreadId, conversation.CustomerHandle, conversation.CustomerDisplayName, conversation.UnreadCount));
        Assert.Equal(sentAt, DateTime.SpecifyKind(conversation.LastInboundAt!.Value, DateTimeKind.Utc));

        // Meta delivering the same signed request again: acknowledged, not recorded twice.
        using (var again = await Post(payload))
        {
            Assert.Equal(HttpStatusCode.OK, again.StatusCode);
            var counts = (await Json(again)).RootElement;
            Assert.Equal((0, 1), (counts.GetProperty("recorded").GetInt32(), counts.GetProperty("duplicates").GetInt32()));
        }
        // Another request carrying the same messages: recorded, but no message is stored twice (wamid).
        using (var resent = await Post(payload.Replace("\"entry\"", " \"entry\"")))
        {
            Assert.Equal(1, (await Json(resent)).RootElement.GetProperty("recorded").GetInt32());
        }
        Assert.Equal(2, await Deliveries(channel));
        Assert.Equal(6, (await Messages(channel)).Count);

        // Status events only (sent, delivered, read): acknowledged and not recorded.
        using (var status = await Post(Fixture("statuses", channel.Phone, waId, Wamid())))
        {
            Assert.Equal(HttpStatusCode.OK, status.StatusCode);
            Assert.Equal(1, (await Json(status)).RootElement.GetProperty("ignored").GetInt32());
        }
        Assert.Equal(2, await Deliveries(channel));
    }

    // ---- outbound ----

    [Fact]
    public async Task A_reply_within_24_hours_is_sent_as_text_with_the_channels_token()
    {
        var channel = await NewChannel(Dev);
        var waId = WaId();
        var conversationId = await Inbound(channel, waId);
        _api.Graph.Reset();
        _api.Graph.Respond = _ => FakeGraphApi.Json(HttpStatusCode.OK,
            $$"""{"messaging_product":"whatsapp","contacts":[{"input":"{{waId}}","wa_id":"{{waId}}"}],"messages":[{"id":"wamid.OUT-0001"}]}""");

        var reply = await Reply(conversationId, "Yes — it ships Thursday.");
        Assert.Equal(("Sent", (string?)null), (reply.GetProperty("deliveryStatus").GetString(), reply.GetProperty("errorMessage").GetString()));

        var call = Assert.Single(_api.Graph.Calls);
        Assert.Equal(HttpMethod.Post, call.Method);
        Assert.Equal($"{WhatsAppApiFactory.GraphBase}/v21.0/{channel.Phone}/messages", call.Url);
        Assert.Equal(Token, call.Bearer);
        var sent = JsonDocument.Parse(call.Body!).RootElement;
        Assert.Equal(("whatsapp", waId, "text", "Yes — it ships Thursday."), (sent.GetProperty("messaging_product").GetString(),
            sent.GetProperty("to").GetString(), sent.GetProperty("type").GetString(), sent.GetProperty("text").GetProperty("body").GetString()));

        var stored = await _api.WithDb(Dev, db => db.Set<ConversationMessage>().AsNoTracking()
            .SingleAsync(m => m.ConversationId == conversationId && m.Direction == MessageDirection.Outbound));
        Assert.Equal(("wamid.OUT-0001", (DateTime?)null), (stored.ExternalMessageId, stored.NextAttemptAt));
    }

    [Fact]
    public async Task Outside_the_window_or_refused_for_good_a_reply_is_not_retried_but_throttling_is()
    {
        var channel = await NewChannel(Dev);
        var conversationId = await Inbound(channel, WaId());

        // More than 24 hours since the customer wrote: not even tried.
        await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == conversationId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.LastInboundAt, DateTime.UtcNow.AddHours(-25))));
        _api.Graph.Reset();
        var late = await Reply(conversationId, "Following up on your order.");
        Assert.Equal("Failed", late.GetProperty("deliveryStatus").GetString());
        Assert.StartsWith(WhatsAppChannelProvider.OutsideWindowError, late.GetProperty("errorMessage").GetString());
        Assert.Equal(JsonValueKind.Null, late.GetProperty("nextAttemptAt").ValueKind);
        Assert.Empty(_api.Graph.Calls);

        await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == conversationId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.LastInboundAt, DateTime.UtcNow.AddMinutes(-5))));
        foreach (var (status, code, message, retried, startsWith) in new[]
                 {
                     (HttpStatusCode.BadRequest, 131047, "Re-engagement message", false, WhatsAppChannelProvider.OutsideWindowError),
                     (HttpStatusCode.BadRequest, 131026, "Message undeliverable", false, "WhatsApp refused it: Message undeliverable"),
                     (HttpStatusCode.Unauthorized, 190, "Error validating access token", false, "WhatsApp refused it: Error validating access token"),
                     (HttpStatusCode.TooManyRequests, 130429, "Rate limit hit", true, "WhatsApp refused it: Rate limit hit"),
                     (HttpStatusCode.ServiceUnavailable, 131016, "Service unavailable", true, "WhatsApp refused it: Service unavailable"),
                 })
        {
            _api.Graph.Respond = _ => FakeGraphApi.Json(status,
                $$$"""{"error":{"message":"{{{message}}}","type":"OAuthException","code":{{{code}}},"error_data":{"messaging_product":"whatsapp","details":"{{{message}}} (details)"},"fbtrace_id":"AbCdEf"}}""");
            var reply = await Reply(conversationId, $"Reply for {code}");
            Assert.Equal("Failed", reply.GetProperty("deliveryStatus").GetString());
            var error = reply.GetProperty("errorMessage").GetString()!;
            Assert.StartsWith(startsWith, error);
            Assert.Contains($"(code {code})", error);
            Assert.Equal(retried, reply.GetProperty("nextAttemptAt").ValueKind != JsonValueKind.Null);
        }

        // Unreachable (a time-out): retried.
        _api.Graph.Respond = _ => throw new TaskCanceledException("timed out");
        var timedOut = await Reply(conversationId, "Reply when Meta is slow");
        Assert.Equal(("Failed", "WhatsApp did not answer in time."), (timedOut.GetProperty("deliveryStatus").GetString(), timedOut.GetProperty("errorMessage").GetString()));
        Assert.NotEqual(JsonValueKind.Null, timedOut.GetProperty("nextAttemptAt").ValueKind);
    }

    // ---- channel admin ----

    [Fact]
    public async Task Health_check_reads_the_phone_number_with_the_token_and_the_channel_has_rules_of_its_own()
    {
        var channel = await NewChannel(Dev, connect: false);
        _api.Graph.Reset();
        var healthy = await HealthCheck(channel);
        Assert.Equal(("Connected", JsonValueKind.Null), (healthy.GetProperty("status").GetString(), healthy.GetProperty("lastError").ValueKind));
        Assert.Equal(WhatsAppChannelProvider.Callback, healthy.GetProperty("callbackUrl").GetString());
        Assert.Equal(JsonValueKind.Null, healthy.GetProperty("webhook").ValueKind);
        var call = Assert.Single(_api.Graph.Calls);
        Assert.Equal((HttpMethod.Get, $"{WhatsAppApiFactory.GraphBase}/v21.0/{channel.Phone}?fields=display_phone_number,verified_name,quality_rating", Token),
            (call.Method, call.Url, call.Bearer));

        // An expired token.
        _api.Graph.Respond = _ => FakeGraphApi.Json(HttpStatusCode.Unauthorized,
            """{"error":{"message":"Error validating access token: Session has expired.","type":"OAuthException","code":190,"fbtrace_id":"x"}}""");
        var expired = await HealthCheck(channel);
        Assert.Equal("Error", expired.GetProperty("status").GetString());
        Assert.Equal("WhatsApp refused it: Error validating access token: Session has expired. (code 190).", expired.GetProperty("lastError").GetString());

        // No token: not asked at all.
        _api.Graph.Reset();
        using (var cleared = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", Admin(Dev), new { clearCredentials = true }))
        {
            Assert.Equal("Disconnected", (await Json(cleared)).RootElement.GetProperty("status").GetString());
        }
        var noToken = await HealthCheck(channel);
        Assert.Equal(("Disconnected", "Set the access token (credentials) first."), (noToken.GetProperty("status").GetString(), noToken.GetProperty("lastError").GetString()));
        Assert.Empty(_api.Graph.Calls);

        // The phone number id goes into Graph URLs: digits only.
        foreach (var bad in new[] { "+1 555 078 3881", "123/../me", "12ab45" })
        {
            using var refused = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1", Admin(Dev),
                new { channelType = "WhatsApp", name = Prefix + "bad", externalAccountId = bad });
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            Assert.True((await Json(refused)).RootElement.GetProperty("errors").TryGetProperty("externalAccountId", out _));
        }

        // Not linked to a workspace webhook endpoint: its messages come by phone number id.
        using var registered = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Webhooks/v1", Admin(Dev), new { name = Prefix + "endpoint", provider = "sandbox" });
        var endpointId = (await Json(registered)).RootElement.GetProperty("endpoint").GetProperty("id").GetString();
        try
        {
            using var link = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", Admin(Dev), new { webhookEndpointId = endpointId });
            Assert.Equal(HttpStatusCode.BadRequest, link.StatusCode);
            Assert.Contains(WhatsAppChannelProvider.Callback, (await Json(link)).RootElement.GetProperty("errors").GetProperty("webhookEndpointId")[0].GetString());
        }
        finally
        {
            (await Send(HttpMethod.Delete, $"/api/{Dev}/CRM/Webhooks/v1/{endpointId}", Admin(Dev))).Dispose();
        }
    }

    // ---- helpers ----

    private sealed record Channel(Guid Id, string Tenant, string Phone);

    private string Admin(string tenant) => _api.Token(tenant, userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    private async Task<Channel> NewChannel(string tenant, string? phone = null, bool connect = true)
    {
        phone ??= PhoneId();
        using var created = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Channels/v1", Admin(tenant),
            new { channelType = "WhatsApp", name = Prefix + phone, externalAccountId = phone, credentials = Token, firstResponseSlaMinutes = 30 });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var view = (await Json(created)).RootElement;
        Assert.Equal("Disconnected", view.GetProperty("status").GetString());
        var channel = new Channel(view.GetProperty("id").GetGuid(), tenant, phone);
        if (connect)
        {
            Assert.Equal("Connected", (await HealthCheck(channel)).GetProperty("status").GetString());
        }
        return channel;
    }

    private async Task<JsonElement> HealthCheck(Channel channel)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{channel.Tenant}/CRM/Channels/v1/{channel.Id}/health-check", Admin(channel.Tenant), new { });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    /// <summary>A customer's text on <paramref name="channel"/>; its conversation.</summary>
    private async Task<Guid> Inbound(Channel channel, string waId)
    {
        using var response = await Post(Fixture("inbound-text", channel.Phone, waId, Wamid()));
        Assert.Equal(1, (await Json(response)).RootElement.GetProperty("recorded").GetInt32());
        return await _api.WithDb(channel.Tenant, db => db.Set<Conversation>().Where(c => c.ChannelAccountId == channel.Id).Select(c => c.Id).SingleAsync());
    }

    private async Task<JsonElement> Reply(Guid conversationId, string text)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversationId}/replies", Admin(Dev), new { text });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    private async Task<HttpResponseMessage> Post(string payload, string? signature = null, bool sign = true)
    {
        var bytes = Encoding.UTF8.GetBytes(payload);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/webhooks/whatsapp") { Content = new ByteArrayContent(bytes) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        var header = sign ? MetaSignature.Compute(WhatsAppApiFactory.AppSecret, bytes) : signature;
        if (header is not null) request.Headers.Add(MetaSignature.Header, header);
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string bearer, object? body = null)
    {
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        if (body is not null) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private Task<int> Deliveries(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == channel.Id));

    private Task<List<ConversationMessage>> Messages(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ChannelAccountId == channel.Id).ToListAsync());

    private static string Fixture(string name, string phone, string waId, string wamid, DateTime? sentAt = null) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "WhatsApp", name + ".json"))
            .Replace("{{PHONE_NUMBER_ID}}", phone).Replace("{{WA_ID}}", waId).Replace("{{WAMID}}", wamid)
            .Replace("{{TIMESTAMP}}", Unix(sentAt ?? DateTime.UtcNow.AddMinutes(-1)));

    private static async Task<JsonDocument> Json(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private static string PhoneId() => "1" + RandomDigits(14);

    private static string WaId() => "9665" + RandomDigits(8);

    private static string Wamid() => "wamid.HBgM" + Guid.NewGuid().ToString("N");

    private static string RandomDigits(int count) =>
        string.Concat(Enumerable.Range(0, count).Select(_ => RandomNumberGenerator.GetInt32(10).ToString(CultureInfo.InvariantCulture)));

    private static string Unix(DateTime at) => new DateTimeOffset(DateTime.SpecifyKind(at, DateTimeKind.Utc)).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);

    private static DateTime TrimToSeconds(DateTime at) => new(at.Ticks - at.Ticks % TimeSpan.TicksPerSecond, DateTimeKind.Utc);
}
