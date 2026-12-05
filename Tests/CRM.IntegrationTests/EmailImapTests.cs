using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CRM.Conversations;
using CRM.Conversations.Email;
using CRM.Conversations.Meta;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using MimeKit;

namespace MyCrm.IntegrationTests;

/// <summary>A mailbox in memory: unread e-mail handed to the poller; what it marks read; scripted check errors.</summary>
public sealed class FakeEmailInbox : IEmailInbox
{
    private readonly List<(MimeMessage Message, bool Seen)> _mail = new();

    public string? CheckError { get; set; }
    public string? PollError { get; set; }
    public List<EmailImapSettings> Checks { get; } = new();

    public void Reset()
    {
        lock (_mail) _mail.Clear();
        Checks.Clear();
        CheckError = null;
        PollError = null;
    }

    public void Deliver(MimeMessage message)
    {
        lock (_mail) _mail.Add((message, false));
    }

    public int Unread { get { lock (_mail) return _mail.Count(m => !m.Seen); } }

    public System.Threading.Tasks.Task<string?> CheckAsync(EmailImapSettings imap, CancellationToken ct)
    {
        Checks.Add(imap);
        return System.Threading.Tasks.Task.FromResult(CheckError);
    }

    public async System.Threading.Tasks.Task<int> PollAsync(EmailImapSettings imap, string mailbox, DateTime since, int max,
        Func<FetchedEmail, System.Threading.Tasks.Task<bool>> handle, CancellationToken ct)
    {
        if (PollError is not null) throw new EmailTransportException(PollError, retryable: true);
        List<int> unread;
        lock (_mail) unread = _mail.Select((m, i) => (m, i)).Where(x => !x.m.Seen).Select(x => x.i).Take(max).ToList();
        foreach (var i in unread)
        {
            MimeMessage message;
            lock (_mail) message = _mail[i].Message;
            if (await handle(ImapEmailInbox.ToInbound(message, mailbox, $"<fallback.{i}@test>")))
            {
                lock (_mail) _mail[i] = (message, true);
            }
        }
        return unread.Count;
    }
}

public sealed class EmailImapApiFactory : CrmApiFactory
{
    public FakeEmailTransport Transport { get; } = new();
    public FakeEmailInbox Inbox { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IEmailTransport>();
            services.AddSingleton<IEmailTransport>(Transport);
            services.RemoveAll<IEmailInbox>();
            services.AddSingleton<IEmailInbox>(Inbox);
            // No Hangfire server: the minutely poll-email-inboxes job would read the fake mailbox in the middle of a test.
            foreach (var hangfire in services.Where(d => d.ServiceType == typeof(Microsoft.Extensions.Hosting.IHostedService)
                         && ((d.ImplementationType?.Namespace ?? d.ImplementationFactory?.Method.DeclaringType?.Namespace ?? string.Empty)
                             .StartsWith("Hangfire", StringComparison.Ordinal))).ToList())
            {
                services.Remove(hangfire);
            }
        });
    }
}

/// <summary>
/// Incoming e-mail by IMAP: settings inside the Email channel's credentials (validated, hinted, never shown), the
/// health check signing in, the poller storing new mail as messages that thread by In-Reply-To / References (the
/// customer's answer to our reply comes back to the same conversation), dedupe by Message-ID, our own mail skipped,
/// and mailbox errors reported. Test channels are "t-imap …", removed before and after each test.
/// </summary>
public sealed class EmailImapTests : IClassFixture<EmailImapApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Prefix = "t-imap ";
    private const string Mailbox = "shop@nile.test";
    private const string Credentials = """
        {"host":"smtp.nile.test","port":587,"security":"StartTls","username":"shop@nile.test","password":"smtp-secret-1",
         "imap":{"host":"imap.nile.test","port":993,"security":"SslOnConnect","username":"shop@nile.test","password":"imap-secret-1"}}
        """;

    private readonly EmailImapApiFactory _api;
    private readonly HttpClient _client;

    public EmailImapTests(EmailImapApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public Task InitializeAsync()
    {
        _api.Inbox.Reset();
        _api.Transport.Reset();
        return RemoveTestRows();
    }

    public Task DisposeAsync() => RemoveTestRows();

    private Task<int> RemoveTestRows() => _api.WithDb(Dev, async db =>
    {
        var ids = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(Prefix)).Select(a => a.Id).ToListAsync();
        db.RemoveRange(await db.Set<Conversation>().Where(c => ids.Contains(c.ChannelAccountId)).ToListAsync());
        await db.SaveChangesAsync();
        db.RemoveRange(await db.Set<ChannelAccount>().Where(a => ids.Contains(a.Id)).ToListAsync());
        return await db.SaveChangesAsync();
    });

    [Fact]
    public async Task Imap_settings_are_validated_shown_as_a_hint_and_checked_by_the_health_check()
    {
        using (var bad = await Send(HttpMethod.Post, "Channels/v1", new { channelType = "Email", name = Prefix + "bad", externalAccountId = Mailbox,
                   credentials = """{"host":"smtp.nile.test","imap":{"host":"imap.nile.test","username":"shop@nile.test"}}""" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
            Assert.Contains("IMAP needs a username and a password", await bad.Content.ReadAsStringAsync());
        }

        var channel = await NewChannel(connect: false);
        var view = await Json(await Send(HttpMethod.Get, $"Channels/v1/{channel}"));
        var hint = view.GetProperty("credentialsHint").GetString()!;
        Assert.Equal("shop@nile.test@smtp.nile.test:587 (StartTls) · IMAP shop@nile.test@imap.nile.test:993", hint);
        Assert.DoesNotContain("secret", view.GetRawText());

        _api.Inbox.CheckError = "IMAP imap.nile.test refused the sign-in for shop@nile.test (for Gmail or Outlook.com use an app password).";
        var failed = await Json(await Send(HttpMethod.Post, $"Channels/v1/{channel}/health-check", new { }));
        Assert.Equal(("Error", _api.Inbox.CheckError), (failed.GetProperty("status").GetString(), failed.GetProperty("lastError").GetString()));
        _api.Inbox.CheckError = null;
        var ok = await Json(await Send(HttpMethod.Post, $"Channels/v1/{channel}/health-check", new { }));
        Assert.Equal("Connected", ok.GetProperty("status").GetString());
        var checkedImap = _api.Inbox.Checks.Last();
        Assert.Equal(("imap.nile.test", 993, ImapSecurity.SslOnConnect, "INBOX"), (checkedImap.Host, checkedImap.Port, checkedImap.Security, checkedImap.Folder));
    }

    [Fact]
    public async Task New_mail_becomes_messages_that_thread_by_their_headers_and_our_reply_continues_the_thread()
    {
        var channel = await NewChannel();
        var first = Mail("<order-q1@customer.test>", "sara@customer.test", "Sara Khalil", "Order NT-10482", "Where is my order?");
        _api.Inbox.Deliver(first);
        _api.Inbox.Deliver(Mail("<order-q2@customer.test>", "sara@customer.test", "Sara Khalil", "Re: Order NT-10482", "Any news?",
            inReplyTo: "order-q1@customer.test"));
        _api.Inbox.Deliver(Mail("<ours@nile.test>", Mailbox, "Shop", "Out of office", "Our own mail")); // skipped, but marked read

        var poll = await Json(await Send(HttpMethod.Post, $"Channels/v1/{channel}/poll-inbox", new { }));
        Assert.Equal((3, 2, JsonValueKind.Null), (poll.GetProperty("read").GetInt32(), poll.GetProperty("stored").GetInt32(), poll.GetProperty("error").ValueKind));
        Assert.Equal(0, _api.Inbox.Unread);

        var conversation = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel));
        Assert.Equal(("sara@customer.test", "Sara Khalil", "Order NT-10482", "<order-q1@customer.test>"),
            (conversation.CustomerHandle, conversation.CustomerDisplayName, conversation.Subject, conversation.ExternalThreadId));
        var bodies = await _api.WithDb(Dev, db => db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ConversationId == conversation.Id)
            .OrderBy(m => m.CreatedAt).Select(m => m.Body).ToListAsync());
        Assert.Equal(new[] { "Where is my order?", "Any news?" }, bodies);

        // Our reply goes out threaded; the customer's answer to it comes back to the same conversation.
        using (var reply = await Send(HttpMethod.Post, $"Conversations/v1/{conversation.Id}/replies", new { text = "It ships today." }))
        {
            Assert.Equal("Sent", (await Json(reply)).GetProperty("deliveryStatus").GetString());
        }
        var sent = _api.Transport.Sent.Single().Email;
        Assert.Equal(("Re: Order NT-10482", "<order-q2@customer.test>", "sara@customer.test"), (sent.Subject, sent.InReplyTo, sent.To));
        Assert.Contains("<order-q1@customer.test>", sent.References);
        _api.Inbox.Deliver(Mail("<order-q3@customer.test>", "sara@customer.test", "Sara Khalil", "Re: Order NT-10482", "Thanks!",
            inReplyTo: sent.MessageId.Trim('<', '>'), references: new[] { "order-q1@customer.test", sent.MessageId.Trim('<', '>') }));
        await Send(HttpMethod.Post, $"Channels/v1/{channel}/poll-inbox", new { });
        Assert.Equal(1, await _api.WithDb(Dev, db => db.Set<Conversation>().CountAsync(c => c.ChannelAccountId == channel)));
        Assert.Equal(4, await _api.WithDb(Dev, db => db.Set<ConversationMessage>().CountAsync(m => m.ConversationId == conversation.Id)));

        // The same e-mail read again (marked unread elsewhere): stored once.
        _api.Inbox.Deliver(first);
        var again = await Json(await Send(HttpMethod.Post, $"Channels/v1/{channel}/poll-inbox", new { }));
        Assert.Equal((1, 0), (again.GetProperty("read").GetInt32(), again.GetProperty("stored").GetInt32()));
    }

    [Fact]
    public async Task Mailbox_errors_are_reported_and_a_channel_without_imap_or_of_another_type_is_refused()
    {
        var channel = await NewChannel();
        _api.Inbox.PollError = "IMAP imap.nile.test:993 cannot be reached (TimedOut).";
        var failed = await Json(await Send(HttpMethod.Post, $"Channels/v1/{channel}/poll-inbox", new { }));
        Assert.Equal(_api.Inbox.PollError, failed.GetProperty("error").GetString());

        var live = await Json(await Send(HttpMethod.Get, "Channels/v1/live-setup"));
        var email = live.GetProperty("email").EnumerateArray().Single(e => e.GetProperty("id").GetGuid() == channel);
        Assert.Equal("IMAP", email.GetProperty("inbound").GetString());
        Assert.Equal(_api.Inbox.PollError, email.GetProperty("lastPoll").GetProperty("error").GetString());

        var smtpOnly = await NewChannel(credentials: """{"host":"smtp.nile.test","port":587,"security":"StartTls"}""", connect: false);
        var none = await Json(await Send(HttpMethod.Post, $"Channels/v1/{smtpOnly}/poll-inbox", new { }));
        Assert.Equal("This channel has no IMAP settings.", none.GetProperty("error").GetString());

        using var sandbox = await Send(HttpMethod.Post, "Channels/v1", new { channelType = "Sandbox", name = Prefix + "sandbox" });
        var sandboxId = (await Json(sandbox)).GetProperty("id").GetGuid();
        using var notEmail = await Send(HttpMethod.Post, $"Channels/v1/{sandboxId}/poll-inbox", new { });
        Assert.Equal(HttpStatusCode.Conflict, notEmail.StatusCode);

        using var asRep = new HttpRequestMessage(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1/{channel}/poll-inbox");
        asRep.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: CrmApiFactory.RepId));
        using var refused = await _client.SendAsync(asRep);
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
    }

    // ---- helpers ----

    private static MimeMessage Mail(string id, string from, string name, string subject, string text, string? inReplyTo = null, string[]? references = null)
    {
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(name, from));
        message.To.Add(MailboxAddress.Parse(Mailbox));
        message.Subject = subject;
        message.MessageId = id.Trim('<', '>');
        message.Date = DateTimeOffset.UtcNow.AddMinutes(-2);
        if (inReplyTo is not null) message.InReplyTo = inReplyTo;
        foreach (var r in references ?? (inReplyTo is null ? Array.Empty<string>() : new[] { inReplyTo })) message.References.Add(r);
        message.Body = new TextPart("plain") { Text = text };
        return message;
    }

    private async Task<Guid> NewChannel(string credentials = Credentials, bool connect = true)
    {
        using var created = await Send(HttpMethod.Post, "Channels/v1", new
        {
            channelType = "Email", name = Prefix + Guid.NewGuid().ToString("N")[..6], externalAccountId = Mailbox, credentials, firstResponseSlaMinutes = 60,
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await Json(created)).GetProperty("id").GetGuid();
        if (connect)
        {
            using var health = await Send(HttpMethod.Post, $"Channels/v1/{id}/health-check", new { });
            Assert.Equal("Connected", (await Json(health)).GetProperty("status").GetString());
        }
        return id;
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, object? body = null)
    {
        using var request = new HttpRequestMessage(method, $"/api/{Dev}/CRM/{path}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: CrmApiFactory.ManagerId, roles: "CRM.Admin"));
        if (body is not null) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();
}

/// <summary>The API with the Meta app's secrets and a public address that is the test server itself.</summary>
public sealed class LiveSetupApiFactory : CrmApiFactory
{
    public const string AppSecret = "live-setup-app-secret-0123456789";
    public const string VerifyToken = "live-setup-verify-token-0123";

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["WhatsApp__AppSecret"] = AppSecret,
        ["WhatsApp__VerifyToken"] = VerifyToken,
        ["Webhooks__PublicBaseUrl"] = "http://localhost/",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        // "Through the tunnel" reaches this test server.
        builder.ConfigureServices(services => services.AddHttpClient(ChannelLiveSetupEndpoint.SelfTestClient)
            .ConfigurePrimaryHttpMessageHandler(() => Server.CreateHandler()));
    }
}

/// <summary>
/// Settings › Channels › Live setup: public callback URLs, whether the Meta secrets are set (never their values),
/// the self-test through the public address, and what the callbacks saw (verification, unrouted account ids,
/// refused signatures). Admins only.
/// </summary>
public sealed class LiveSetupTests : IClassFixture<LiveSetupApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly LiveSetupApiFactory _api;
    private readonly HttpClient _client;

    public LiveSetupTests(LiveSetupApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task Shows_the_callbacks_and_which_secrets_are_set_never_their_values()
    {
        using var response = await Send(HttpMethod.Get, "Channels/v1/live-setup", admin: true);
        var raw = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain(LiveSetupApiFactory.AppSecret, raw);
        Assert.DoesNotContain(LiveSetupApiFactory.VerifyToken, raw);
        var live = JsonDocument.Parse(raw).RootElement;
        Assert.Equal("http://localhost", live.GetProperty("publicBaseUrl").GetString());
        var meta = live.GetProperty("meta").EnumerateArray().ToDictionary(m => m.GetProperty("product").GetString()!);
        Assert.Equal(new[] { "WhatsApp", "Facebook", "Instagram" }, meta.Keys);
        Assert.Equal(("http://localhost/api/webhooks/facebook", true, "WhatsApp (shared Meta app)"),
            (meta["Facebook"].GetProperty("callbackUrl").GetString(), meta["Facebook"].GetProperty("configured").GetBoolean(),
             meta["Facebook"].GetProperty("secretsFrom").GetString()));
        Assert.Equal("WhatsApp", meta["WhatsApp"].GetProperty("secretsFrom").GetString());
        Assert.False(meta["WhatsApp"].GetProperty("graphIsLocal").GetBoolean());

        using var asRep = await Send(HttpMethod.Get, "Channels/v1/live-setup", admin: false);
        Assert.Equal(HttpStatusCode.Forbidden, asRep.StatusCode);
    }

    [Fact]
    public async Task Tests_the_callback_through_the_public_address_and_records_what_meta_sends()
    {
        using (var test = await Send(HttpMethod.Post, "Channels/v1/live-setup/Instagram/test-callback", admin: true))
        {
            var result = JsonDocument.Parse(await test.Content.ReadAsStringAsync()).RootElement;
            Assert.True(result.GetProperty("ok").GetBoolean(), result.GetRawText());
            Assert.Equal(200, result.GetProperty("status").GetInt32());
            Assert.DoesNotContain(LiveSetupApiFactory.VerifyToken, result.GetRawText());
        }
        using (var unknown = await Send(HttpMethod.Post, "Channels/v1/live-setup/Telegram/test-callback", admin: true))
        {
            Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
        }

        // Meta: a signed delivery for a page no channel has, and one with a wrong signature.
        var unroutedPage = "9" + Random.Shared.NextInt64(100000000000, 999999999999);
        var payload = $$"""{"object":"page","entry":[{"id":"{{unroutedPage}}","time":1,"messaging":[{"sender":{"id":"71234567"},"recipient":{"id":"{{unroutedPage}}"},"timestamp":1,"message":{"mid":"m_1","text":"Hi"} }]}]}""";
        using (var unrouted = await PostSigned("/api/webhooks/facebook", payload, LiveSetupApiFactory.AppSecret))
        {
            Assert.Equal(1, JsonDocument.Parse(await unrouted.Content.ReadAsStringAsync()).RootElement.GetProperty("unrouted").GetInt32());
        }
        using (var forged = await PostSigned("/api/webhooks/facebook", payload, "not-the-app-secret"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, forged.StatusCode);
        }

        using var response = await Send(HttpMethod.Get, "Channels/v1/live-setup", admin: true);
        var meta = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("meta").EnumerateArray()
            .ToDictionary(m => m.GetProperty("product").GetString()!, m => m.GetProperty("activity"));
        Assert.True(meta["Instagram"].GetProperty("lastVerificationOk").GetBoolean());
        Assert.Equal(unroutedPage, meta["Facebook"].GetProperty("lastUnroutedAccountId").GetString());
        Assert.True(meta["Facebook"].GetProperty("refused").GetInt32() >= 1);
        Assert.StartsWith("Signature", meta["Facebook"].GetProperty("lastRefusedReason").GetString());
    }

    private async Task<HttpResponseMessage> PostSigned(string path, string payload, string secret)
    {
        var bytes = Encoding.UTF8.GetBytes(payload);
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = new ByteArrayContent(bytes) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        request.Headers.Add(MetaSignature.Header, MetaSignature.Compute(secret, bytes));
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, bool admin)
    {
        using var request = new HttpRequestMessage(method, $"/api/{Dev}/CRM/{path}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer",
            admin ? _api.Token(userId: CrmApiFactory.ManagerId, roles: "CRM.Admin") : _api.Token(userId: CrmApiFactory.RepId));
        if (method == HttpMethod.Post) request.Content = JsonContent.Create(new { });
        return await _client.SendAsync(request);
    }
}
