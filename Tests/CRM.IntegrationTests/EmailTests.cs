using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CRM.Conversations;
using CRM.Conversations.Email;
using CRM.Webhooks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace MyCrm.IntegrationTests;

/// <summary>Records sent e-mail; <see cref="Fail"/> and <see cref="CheckError"/> script failures.</summary>
public sealed class FakeEmailTransport : IEmailTransport
{
    private readonly List<(EmailSmtpSettings Smtp, OutboundEmail Email)> _sent = new();

    public Func<OutboundEmail, EmailTransportException?>? Fail { get; set; }
    public string? CheckError { get; set; }
    public List<EmailSmtpSettings> Checks { get; } = new();

    public IReadOnlyList<(EmailSmtpSettings Smtp, OutboundEmail Email)> Sent { get { lock (_sent) return _sent.ToList(); } }

    public void Reset()
    {
        lock (_sent) _sent.Clear();
        Checks.Clear();
        Fail = null;
        CheckError = null;
    }

    public System.Threading.Tasks.Task SendAsync(EmailSmtpSettings smtp, OutboundEmail email, CancellationToken ct)
    {
        if (Fail?.Invoke(email) is { } failure) throw failure;
        lock (_sent) _sent.Add((smtp, email));
        return System.Threading.Tasks.Task.CompletedTask;
    }

    public System.Threading.Tasks.Task<string?> CheckAsync(EmailSmtpSettings smtp, CancellationToken ct)
    {
        Checks.Add(smtp);
        return System.Threading.Tasks.Task.FromResult(CheckError);
    }
}

public sealed class EmailApiFactory : CrmApiFactory
{
    public FakeEmailTransport Transport { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services =>
        {
            services.RemoveAll<IEmailTransport>();
            services.AddSingleton<IEmailTransport>(Transport);
        });
    }
}

/// <summary>
/// Omnichannel step A9: Email channels. Recorded inbound-parse payloads (Fixtures/Email) posted, signed, to the
/// workspace's "email" webhook endpoint linked to the channel; threading by In-Reply-To / References; replies through
/// a fake transport; health; and workspace isolation. Test channels are "t-em …", removed before and after each test.
/// </summary>
public sealed class EmailTests : IClassFixture<EmailApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-em ";
    private const string SmtpJson = """{"host":"smtp.acme.test","port":587,"security":"StartTls","username":"mailer@acme.test","password":"smtp-pass-1234","fromName":"Acme Support"}""";

    private readonly EmailApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = Guid.NewGuid().ToString("N")[..8];
    private int _deliveries;

    public EmailTests(EmailApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public Task InitializeAsync()
    {
        _api.Transport.Reset();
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
                var endpoints = accounts.Where(a => a.WebhookEndpointId != null).Select(a => a.WebhookEndpointId!.Value).ToList();
                db.RemoveRange(await db.Set<WebhookDelivery>().Where(d => endpoints.Contains(d.EndpointId)).ToListAsync());
                db.RemoveRange(await db.Set<ConversationMessage>().Where(m => ids.Contains(m.ChannelAccountId)).ToListAsync());
                db.RemoveRange(await db.Set<Conversation>().Where(c => ids.Contains(c.ChannelAccountId)).ToListAsync());
                await db.SaveChangesAsync();
                db.RemoveRange(accounts);
                db.RemoveRange(await db.Set<CRM.Models.Contact>().Where(c => c.FullName != null && c.FullName.StartsWith(Prefix)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- inbound ----

    [Fact]
    public async Task Only_a_signed_email_for_the_channels_mailbox_is_taken()
    {
        var channel = await NewChannel(Dev);
        var payload = Fixture("inbound-new", channel, MessageId("a"), Customer("jane"));

        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        using (var forged = Request(channel, payload, timestamp, "v1=" + new string('0', 64)))
        using (var response = await _client.SendAsync(forged))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
        Assert.Equal(0, await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == channel.EndpointId)));

        var other = await Deliver(channel, payload.Replace($"\"recipient\": \"{channel.Mailbox}\"", "\"recipient\": \"sales@elsewhere.test\""));
        Assert.Equal((WebhookDeliveryStatus.Rejected, true), (other.Status, other.Error!.StartsWith("AccountMismatch")));
        var noId = await Deliver(channel, payload.Replace("\"messageId\"", "\"messageIdent\""));
        Assert.Equal("PayloadInvalid: messageId is required.", noId.Error);
        var noFrom = await Deliver(channel, payload.Replace("\"from\"", "\"sender\""));
        Assert.StartsWith("PayloadInvalid: from is required", noFrom.Error);
        Assert.Empty(await Messages(channel));

        // The mailbox in another case is the same mailbox.
        var ok = await Deliver(channel, payload.Replace($"\"recipient\": \"{channel.Mailbox}\"", $"\"recipient\": \"{channel.Mailbox.ToUpperInvariant()}\""));
        Assert.Equal(WebhookDeliveryStatus.Processed, ok.Status);
        Assert.Single(await Messages(channel));
    }

    [Fact]
    public async Task A_new_email_opens_a_conversation_once_by_its_message_id_with_clean_text()
    {
        var channel = await NewChannel(Dev);
        var sentAt = new DateTime(DateTime.UtcNow.AddMinutes(-5).Ticks / TimeSpan.TicksPerSecond * TimeSpan.TicksPerSecond, DateTimeKind.Utc);
        var id = MessageId("new");
        var from = Customer("Jane.Doe");
        var payload = Fixture("inbound-new", channel, id, from, sentAt);

        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, payload)).Status);
        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, payload)).Status); // delivered again (a new signature)

        var conversation = await SingleConversation(channel);
        Assert.Equal((id, from.ToLowerInvariant(), "Jane Customer", "Order 1042 — delivery date"),
            (conversation.ExternalThreadId, conversation.CustomerHandle, conversation.CustomerDisplayName, conversation.Subject));
        Assert.Equal(id, conversation.LastInboundExternalId);
        var message = Assert.Single(await Messages(channel));
        Assert.Equal("Hello,\n\nCould you confirm the delivery date for order 1042?\n\nThanks,\nJane", message.Body); // text wins over HTML
        Assert.Equal((id, from.ToLowerInvariant(), sentAt), (message.ExternalMessageId, message.SenderHandle, DateTime.SpecifyKind(message.CreatedAt, DateTimeKind.Utc)));

        // HTML only: readable text, no markup, scripts or styles.
        await Deliver(channel, Fixture("inbound-html-only", channel, MessageId("html"), Customer("omar")));
        var html = (await Messages(channel)).Single(m => m.SenderName == "Omar Haddad");
        Assert.Equal("Hi team,\nWe need 40 units & a quote by Friday.\nModel A\nModel B\nOld quoted text", html.Body);

        // Our own mail coming back to the mailbox is not a customer's.
        await Deliver(channel, Fixture("inbound-new", channel, MessageId("loop"), channel.Mailbox));
        Assert.Equal(2, (await Messages(channel)).Count);
    }

    [Fact]
    public async Task Answers_continue_their_conversation_by_references_in_reply_to_or_our_reply()
    {
        var channel = await NewChannel(Dev);
        var jane = Customer("jane");
        var root = MessageId("root");
        var now = DateTime.UtcNow;
        await Deliver(channel, Fixture("inbound-new", channel, root, jane, now.AddMinutes(-10)));
        var conversation = await SingleConversation(channel);

        // In-Reply-To only (no References).
        var second = MessageId("second");
        await Deliver(channel, Reply(channel, second, jane, inReplyTo: root, references: "", text: "Second", now.AddMinutes(-8)));
        // References with the thread's first e-mail first.
        var third = MessageId("third");
        await Deliver(channel, Reply(channel, third, jane, inReplyTo: second, references: $"{root} {second}", text: "Third", now.AddMinutes(-6)));
        // An explicit thread key, nothing else.
        await Deliver(channel, Fixture("inbound-new", channel, MessageId("keyed"), jane, now.AddMinutes(-4))
            .Replace("\"cc\": []", $"\"cc\": [], \"threadKey\": \"{root}\""));

        // An answer to our reply: found by our Message-ID.
        using (await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversation.Id}/replies", new { text = "It ships Thursday." })) { }
        var ours = Assert.Single(_api.Transport.Sent).Email.MessageId;
        await Deliver(channel, Reply(channel, MessageId("fourth"), jane, inReplyTo: ours, references: "", text: "Fourth", DateTime.UtcNow));

        // An unrelated e-mail starts a new conversation.
        await Deliver(channel, Fixture("inbound-new", channel, MessageId("unrelated"), jane));

        var conversations = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().Where(c => c.ChannelAccountId == channel.Id).ToListAsync());
        Assert.Equal(2, conversations.Count);
        var thread = await Messages(channel, conversation.Id);
        Assert.Equal(new[] { "Hello,", "Second", "Third", "Hello," },
            thread.Where(m => m.Direction == MessageDirection.Inbound).Take(4).Select(m => m.Body.Split('\n')[0]));
        Assert.Contains(thread, m => m.Direction == MessageDirection.Inbound && m.Body.StartsWith("Fourth"));
        Assert.Equal(6, thread.Count); // 5 inbound + our reply
        var stored = conversations.Single(c => c.Id == conversation.Id);
        Assert.Equal((root, "Order 1042 — delivery date"), (stored.ExternalThreadId, stored.Subject)); // the first e-mail's subject stays
    }

    [Fact]
    public async Task A_new_conversation_links_to_the_contact_with_that_exact_email()
    {
        var channel = await NewChannel(Dev);
        var address = Customer("linked");
        var contactId = await _api.WithDb(Dev, async db =>
        {
            var contact = new CRM.Models.Contact(null, null, null, Prefix + "contact", address.ToUpperInvariant(), null, null, null, null, null)
            {
                Id = Guid.NewGuid(), CreatedBy = "0",
            };
            db.Add(contact);
            await db.SaveChangesAsync();
            return contact.Id;
        });
        await Deliver(channel, Fixture("inbound-new", channel, MessageId("link"), address));
        Assert.Equal(contactId, (await SingleConversation(channel)).ContactId);

        // "linked…" is not a prefix match: another address links nothing.
        await Deliver(channel, Fixture("inbound-new", channel, MessageId("nolink"), "x" + address));
        var unlinked = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel.Id && c.CustomerHandle == "x" + address));
        Assert.Null(unlinked.ContactId);
    }

    // ---- outbound ----

    [Fact]
    public async Task A_reply_is_sent_from_the_mailbox_in_the_customers_thread()
    {
        var channel = await NewChannel(Dev);
        var jane = Customer("jane");
        var root = MessageId("root");
        var latest = MessageId("latest");
        await Deliver(channel, Fixture("inbound-new", channel, root, jane));
        await Deliver(channel, Reply(channel, latest, jane, inReplyTo: root, references: root, text: "Any news?"));
        var conversation = await SingleConversation(channel);

        using var reply = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversation.Id}/replies", new { text = "Yes — it ships Thursday." });
        var view = (await Json(reply)).RootElement;
        Assert.Equal("Sent", view.GetProperty("deliveryStatus").GetString());

        var (smtp, email) = Assert.Single(_api.Transport.Sent);
        Assert.Equal(("smtp.acme.test", 587, "mailer@acme.test", "smtp-pass-1234"), (smtp.Host, smtp.Port, smtp.Username, smtp.Password));
        Assert.Equal((channel.Mailbox, "Acme Support", jane.ToLowerInvariant(), "Re: Order 1042 — delivery date"), (email.From, email.FromName, email.To, email.Subject));
        Assert.Equal(latest, email.InReplyTo);
        Assert.Equal(new[] { root, latest }, email.References);
        Assert.Matches($"^<[0-9a-f]{{32}}@{channel.Mailbox.Split('@')[1].Replace(".", "\\.")}>$", email.MessageId);
        Assert.Equal("Yes — it ships Thursday.", email.Body);
        var stored = await _api.WithDb(Dev, db => db.Set<ConversationMessage>().AsNoTracking().SingleAsync(m => m.Id == view.GetProperty("id").GetGuid()));
        Assert.Equal(email.MessageId, stored.ExternalMessageId);
    }

    [Fact]
    public async Task Permanent_refusals_are_not_retried_and_temporary_ones_are()
    {
        var channel = await NewChannel(Dev);
        await Deliver(channel, Fixture("inbound-new", channel, MessageId("root"), Customer("jane")));
        var conversation = await SingleConversation(channel);

        foreach (var (failure, retried) in new[]
                 {
                     (new EmailTransportException("The SMTP server refused the message (550): no such user", retryable: false), false),
                     (new EmailTransportException("The SMTP server refused the sign-in (535).", retryable: false), false),
                     (new EmailTransportException("The SMTP server asked to try later (451): try again", retryable: true), true),
                     (new EmailTransportException("The SMTP server could not be reached.", retryable: true), true),
                 })
        {
            _api.Transport.Fail = _ => failure;
            using var reply = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversation.Id}/replies", new { text = $"Reply {failure.Message.Length}" });
            var view = (await Json(reply)).RootElement;
            Assert.Equal(("Failed", failure.Message), (view.GetProperty("deliveryStatus").GetString(), view.GetProperty("errorMessage").GetString()));
            Assert.Equal(retried, view.GetProperty("nextAttemptAt").ValueKind != JsonValueKind.Null);
        }

        // A customer handle that is not an address, or SMTP settings removed: not tried at all.
        _api.Transport.Reset();
        await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == conversation.Id).ExecuteUpdateAsync(s => s.SetProperty(c => c.CustomerHandle, "+15550001111")));
        using (var noAddress = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversation.Id}/replies", new { text = "To a phone?" }))
        {
            var view = (await Json(noAddress)).RootElement;
            Assert.Equal(("Failed", "The customer's handle is not an e-mail address.", JsonValueKind.Null),
                (view.GetProperty("deliveryStatus").GetString(), view.GetProperty("errorMessage").GetString(), view.GetProperty("nextAttemptAt").ValueKind));
        }
        Assert.Empty(_api.Transport.Sent);
    }

    // ---- channel admin ----

    [Fact]
    public async Task Health_settings_and_linking_follow_the_email_rules()
    {
        var channel = await NewChannel(Dev, mailbox: $"Support.{_run}@Acme.TEST");
        var view = await View(channel);
        Assert.Equal(channel.Mailbox, view.GetProperty("externalAccountId").GetString()); // stored in lower case
        Assert.Equal($"support.{_run}@acme.test", channel.Mailbox);
        Assert.Equal("mailer@acme.test@smtp.acme.test:587 (StartTls)", view.GetProperty("credentialsHint").GetString());
        Assert.DoesNotContain("smtp-pass-1234", view.GetRawText());
        Assert.Equal("email", view.GetProperty("webhookProvider").GetString());
        Assert.Equal("Active", view.GetProperty("webhook").GetProperty("status").GetString());

        Assert.Equal(("Connected", JsonValueKind.Null), await Health(channel));
        Assert.Equal("smtp.acme.test", Assert.Single(_api.Transport.Checks).Host);
        _api.Transport.CheckError = "smtp.acme.test:587 cannot be reached (ConnectionRefused).";
        Assert.Equal("Error", (await Health(channel)).Status);
        Assert.Equal("smtp.acme.test:587 cannot be reached (ConnectionRefused).", (await View(channel)).GetProperty("lastError").GetString());
        using (await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", new { clearCredentials = true })) { }
        var cleared = await Health(channel);
        Assert.Equal("Disconnected", cleared.Status);
        Assert.Equal("Set the SMTP settings (credentials) first.", (await View(channel)).GetProperty("lastError").GetString());

        // Refused: a mailbox that is not one address, SMTP settings that are not valid, a sandbox endpoint.
        foreach (var body in new object[]
                 {
                     new { channelType = "Email", name = Prefix + "bad", externalAccountId = "Support <support@acme.test>" },
                     new { channelType = "Email", name = Prefix + "bad", externalAccountId = "support@acme.test", credentials = """{"host":"smtp.acme.test","port":465}""" },
                     new { channelType = "Email", name = Prefix + "bad", externalAccountId = "support@acme.test", credentials = "smtp-password" },
                 })
        {
            using var refused = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1", body);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        var (sandboxEndpoint, _) = await RegisterEndpoint(Dev, "sandbox");
        using (var wrongEndpoint = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1",
                   new { channelType = "Email", name = Prefix + "bad", externalAccountId = "support@acme.test", webhookEndpointId = sandboxEndpoint }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, wrongEndpoint.StatusCode);
            Assert.Contains("'email' webhook endpoint", (await Json(wrongEndpoint)).RootElement.GetProperty("errors").GetProperty("webhookEndpointId")[0].GetString());
        }
    }

    [Fact]
    public async Task Workspaces_never_see_or_thread_into_each_others_email()
    {
        var mailbox = $"shared.{_run}@acme.test"; // the same mailbox connected in two workspaces
        var mine = await NewChannel(Dev, mailbox: mailbox);
        var theirs = await NewChannel(Dev2, mailbox: mailbox);
        var id = MessageId("both");
        var jane = Customer("jane");

        await Deliver(mine, Fixture("inbound-new", mine, id, jane));
        await Deliver(theirs, Fixture("inbound-new", theirs, id, jane)); // the same message id: stored in each workspace
        Assert.Single(await Messages(mine));
        Assert.Single(await Messages(theirs));

        // An answer delivered to the other workspace continues only that workspace's conversation.
        var devConversation = await SingleConversation(mine);
        await Deliver(theirs, Reply(theirs, MessageId("answer"), jane, inReplyTo: id, references: id, text: "Answer"));
        Assert.Single(await Messages(mine, devConversation.Id));
        var dev2 = await _api.WithDb(Dev2, db => db.Set<Conversation>().AsNoTracking().Where(c => c.ChannelAccountId == theirs.Id).ToListAsync());
        Assert.Single(dev2);
        Assert.Equal(2, (await Messages(theirs)).Count);
        Assert.All(dev2, c => Assert.Equal(Dev2, c.TenantId));

        // The dev endpoint's deliveries never reach the other workspace's channel.
        await Deliver(mine, Fixture("inbound-new", mine, MessageId("only-dev"), jane));
        Assert.Equal(2, (await Messages(theirs)).Count);
    }

    // ---- helpers ----

    private sealed record Channel(Guid Id, string Tenant, string Mailbox, Guid EndpointId, string Secret);

    private sealed record Delivered(Guid Id, string Status, string? Error);

    private string Admin(string tenant) => _api.Token(tenant, userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    private string Customer(string name) => $"{name}.{_run}@customer.test";

    private string MessageId(string name) => $"<{name}.{_run}.{Guid.NewGuid():N}@mail.customer.test>";

    private async Task<Channel> NewChannel(string tenant, string? mailbox = null)
    {
        var (endpoint, secret) = await RegisterEndpoint(tenant, "email");
        mailbox ??= $"support.{_run}.{Guid.NewGuid():N}"[..30] + "@acme.test";
        using var created = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Channels/v1", new
        {
            channelType = "Email", name = Prefix + mailbox, externalAccountId = mailbox, credentials = SmtpJson, webhookEndpointId = endpoint,
            firstResponseSlaMinutes = 60,
        }, tenant);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var view = (await Json(created)).RootElement;
        return new Channel(view.GetProperty("id").GetGuid(), tenant, view.GetProperty("externalAccountId").GetString()!, endpoint, secret);
    }

    private async Task<(Guid Id, string Secret)> RegisterEndpoint(string tenant, string provider)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Webhooks/v1", new { name = Prefix + provider, provider }, tenant);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = (await Json(response)).RootElement;
        return (body.GetProperty("endpoint").GetProperty("id").GetGuid(), body.GetProperty("secret").GetString()!);
    }

    private async Task<JsonElement> View(Channel channel)
    {
        using var response = await Send(HttpMethod.Get, $"/api/{channel.Tenant}/CRM/Channels/v1/{channel.Id}", null, channel.Tenant);
        return (await Json(response)).RootElement.Clone();
    }

    private async Task<(string Status, JsonValueKind Error)> Health(Channel channel)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{channel.Tenant}/CRM/Channels/v1/{channel.Id}/health-check", new { }, channel.Tenant);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var view = (await Json(response)).RootElement;
        return (view.GetProperty("status").GetString()!, view.GetProperty("lastError").ValueKind);
    }

    private async Task<Delivered> Deliver(Channel channel, string payload)
    {
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        payload += new string(' ', Interlocked.Increment(ref _deliveries)); // each delivery a distinct signed request (no replay refusal)
        var signature = "v1=" + WebhookSignature.Compute(channel.Secret, timestamp, Encoding.UTF8.GetBytes(payload));
        using var request = Request(channel, payload, timestamp, signature);
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var id = (await Json(response)).RootElement.GetProperty("deliveryId").GetGuid();
        return await _api.WithDb(channel.Tenant, db => db.Set<WebhookDelivery>().AsNoTracking().Where(d => d.Id == id)
            .Select(d => new Delivered(d.Id, d.Status, d.Error)).SingleAsync());
    }

    private static HttpRequestMessage Request(Channel channel, string payload, string timestamp, string signature)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/email/{channel.EndpointId}")
        {
            Content = new StringContent(payload, Encoding.UTF8, "application/json"),
        };
        request.Headers.Add(WebhookSignature.TimestampHeader, timestamp);
        request.Headers.Add(WebhookSignature.SignatureHeader, signature);
        return request;
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, object? body, string tenant = Dev)
    {
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Admin(tenant));
        if (body is not null) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private Task<Conversation> SingleConversation(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel.Id));

    private Task<List<ConversationMessage>> Messages(Channel channel, Guid? conversationId = null) =>
        _api.WithDb(channel.Tenant, db => db.Set<ConversationMessage>().AsNoTracking()
            .Where(m => m.ChannelAccountId == channel.Id && (conversationId == null || m.ConversationId == conversationId))
            .OrderBy(m => m.CreatedAt).ToListAsync());

    private static string Fixture(string name, Channel channel, string messageId, string from, DateTime? date = null) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Email", name + ".json"))
            .Replace("{{MAILBOX}}", channel.Mailbox).Replace("{{MESSAGE_ID}}", messageId).Replace("{{FROM}}", from)
            .Replace("{{DATE}}", (date ?? DateTime.UtcNow.AddMinutes(-1)).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture));

    private static string Reply(Channel channel, string messageId, string from, string inReplyTo, string references, string text, DateTime? date = null) =>
        Fixture("inbound-reply", channel, messageId, from, date ?? DateTime.UtcNow)
            .Replace("{{IN_REPLY_TO}}", inReplyTo).Replace("{{REFERENCES}}", references).Replace("{{TEXT}}", text);

    private static async Task<JsonDocument> Json(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync());
}
