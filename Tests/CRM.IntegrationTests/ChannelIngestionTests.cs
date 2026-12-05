using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CRM.Audit;
using CRM.Conversations;
using CRM.Webhooks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Omnichannel step A2: sandbox webhook deliveries (recorded payloads in Fixtures/Sandbox) become conversations and
/// messages of the ChannelAccount linked to the endpoint. Test channel accounts are named "t-ing …"; their deliveries,
/// conversations and messages are removed before and after every test, in both dev tenants.
/// </summary>
public sealed class ChannelIngestionTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-ing ";
    private const int Sla = 30;

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _admin;

    public ChannelIngestionTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
        _admin = api.Token(userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
    }

    public Task InitializeAsync() => RemoveTestRows();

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
                db.RemoveRange(await db.Set<CRM.Models.Lead>().Where(l => l.Company.StartsWith(Prefix)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- verification ----

    [Fact]
    public async Task Signature_and_account_are_checked_and_unreadable_or_foreign_payloads_are_rejected_for_good()
    {
        var channel = await NewChannel();
        var payload = Fixture("inbound-single", channel, handle: "+15550002001");

        // A wrong signature is refused before anything is recorded.
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        using (var forged = Request(channel.EndpointId, payload, timestamp, "v1=" + new string('0', 64)))
        using (var response = await _client.SendAsync(forged))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("InvalidSignature", (await Json(response)).RootElement.GetProperty("title").GetString());
        }
        Assert.Equal(0, await Deliveries(channel));

        // Signed, but for another account than the linked one.
        var foreign = await Deliver(channel, Fixture("inbound-single", channel with { ExternalAccountId = "someone-else" }, handle: "+15550002001"));
        Assert.Equal(WebhookDeliveryStatus.Rejected, foreign.Status);
        Assert.StartsWith("AccountMismatch", foreign.Error);

        // Signed, for this account, but not readable.
        var invalid = await Deliver(channel, Fixture("inbound-invalid", channel, handle: "+15550002001"));
        Assert.Equal(WebhookDeliveryStatus.Rejected, invalid.Status);
        Assert.StartsWith("PayloadInvalid: messages[0].text is required", invalid.Error);

        // An endpoint no channel account is linked to.
        var unlinked = await RegisterSandboxEndpoint();
        var orphan = await Deliver(channel with { EndpointId = unlinked.Id, Secret = unlinked.Secret }, payload);
        Assert.Equal(WebhookDeliveryStatus.Rejected, orphan.Status);
        Assert.Equal("No channel account is linked to this webhook endpoint.", orphan.Error);

        Assert.Equal(0, await Conversations(channel));

        // Rejected deliveries are not retried.
        await RunSweep();
        var after = await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().AsNoTracking()
            .Where(d => d.Id == foreign.Id || d.Id == invalid.Id).Select(d => new { d.Status, d.Attempts }).ToListAsync());
        Assert.All(after, d => Assert.Equal((WebhookDeliveryStatus.Rejected, 1), (d.Status, d.Attempts)));
    }

    // ---- conversations, messages, SLA ----

    [Fact]
    public async Task The_first_message_opens_a_conversation_with_its_first_response_due_time()
    {
        var channel = await NewChannel();
        var sentAt = TrimToSeconds(DateTime.UtcNow.AddMinutes(-2));
        var delivery = await Deliver(channel, Fixture("inbound-single", channel, handle: "+15550002002", sentAt: sentAt));
        Assert.Equal(WebhookDeliveryStatus.Processed, delivery.Status);

        var stored = await _api.WithDb(Dev, async db => (
            Delivery: await db.Set<WebhookDelivery>().AsNoTracking().SingleAsync(d => d.Id == delivery.Id),
            Conversation: await db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel.Id),
            Messages: await db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ChannelAccountId == channel.Id).ToListAsync()));

        Assert.Equal(1, stored.Delivery.Attempts);
        Assert.NotNull(stored.Delivery.ProcessedAt);
        Assert.Null(stored.Delivery.Error);

        var c = stored.Conversation;
        Assert.Equal($"{channel.Prefix}-t1", c.ExternalThreadId);
        Assert.Equal("+15550002002", c.CustomerHandle);
        Assert.Equal("Jane Customer", c.CustomerDisplayName);
        Assert.Equal(ConversationStatus.Open, c.Status);
        Assert.Null(c.OwnerId); // unassigned
        Assert.Equal(sentAt, Utc(c.FirstInboundAt));
        Assert.Equal(sentAt.AddMinutes(Sla), Utc(c.FirstResponseDueAt));
        Assert.Null(c.FirstResponseAt);
        Assert.False(c.IsSlaBreached);
        Assert.Equal(sentAt, Utc(c.LastMessageAt));
        Assert.Equal("Hello, do you ship to Riyadh? I need 40 units by Friday.", c.LastMessagePreview);
        Assert.Equal(1, c.UnreadCount);
        Assert.Equal(Dev, c.TenantId);

        var m = Assert.Single(stored.Messages);
        Assert.Equal((MessageDirection.Inbound, MessageDeliveryStatus.Received), (m.Direction, m.DeliveryStatus));
        Assert.Equal($"{channel.Prefix}-m1", m.ExternalMessageId);
        Assert.Equal("Hello, do you ship to Riyadh?\nI need 40 units by Friday.", m.Body);
        Assert.Equal(("+15550002002", "Jane Customer"), (m.SenderHandle, m.SenderName));
        Assert.Equal(c.Id, m.ConversationId);
        Assert.Equal(sentAt, Utc(m.CreatedAt)); // when the customer wrote: the conversation's messages sort by it
    }

    [Fact]
    public async Task A_message_delivered_again_is_stored_once_and_later_messages_keep_the_first_due_time()
    {
        var channel = await NewChannel();
        var first = TrimToSeconds(DateTime.UtcNow.AddMinutes(-10));
        var single = Fixture("inbound-single", channel, handle: "+15550002003", sentAt: first);

        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, single)).Status);
        await Task.Delay(1100); // a new signed timestamp: a new delivery of the same payload
        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, single)).Status);
        Assert.Equal(1, await Messages(channel));
        Assert.Equal(2, await Deliveries(channel));

        // Close it: the customer writing again reopens it.
        await _api.WithDb(Dev, async db =>
        {
            (await db.Set<Conversation>().SingleAsync(c => c.ChannelAccountId == channel.Id)).Status = ConversationStatus.Closed;
            return await db.SaveChangesAsync();
        });

        // m3 (newest), m2 twice (older, before m3 in time) in thread t1, m4 in a new thread t2.
        var later = TrimToSeconds(DateTime.UtcNow.AddMinutes(-1));
        var batch = await Deliver(channel, Fixture("inbound-batch", channel, handle: "+15550002003", otherHandle: "+15550002099",
            sentAt: first.AddMinutes(2), laterAt: later));
        Assert.Equal(WebhookDeliveryStatus.Processed, batch.Status);

        var conversations = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking()
            .Where(c => c.ChannelAccountId == channel.Id).OrderBy(c => c.ExternalThreadId).ToListAsync());
        Assert.Equal(2, conversations.Count);
        var t1 = conversations[0];
        Assert.Equal(4, await Messages(channel));                     // m1, m2, m3, m4
        Assert.Equal(3, t1.UnreadCount);                               // m1, m2, m3
        Assert.Equal(ConversationStatus.Open, t1.Status);              // reopened
        Assert.Equal(later, Utc(t1.LastMessageAt));                    // the newest, whatever the payload order
        Assert.Equal("Also: can you invoice in SAR?", t1.LastMessagePreview);
        Assert.Equal(first, Utc(t1.FirstInboundAt));                   // kept
        Assert.Equal(first.AddMinutes(Sla), Utc(t1.FirstResponseDueAt));

        var t2 = conversations[1];
        Assert.Equal(("+15550002099", "Omar Buyer", 1), (t2.CustomerHandle, t2.CustomerDisplayName, t2.UnreadCount));
        Assert.NotNull(t2.FirstResponseDueAt);                         // no timestamp: when it was received
        Assert.Equal(Utc(t2.FirstInboundAt)!.Value.AddMinutes(Sla), Utc(t2.FirstResponseDueAt));

        // Processing a delivery again changes nothing.
        var again = await _api.WithServices(async sp =>
        {
            using var scope = sp.CreateScope();
            using (scope.ServiceProvider.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(Dev))
            {
                var db = scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>();
                (await db.Set<WebhookDelivery>().SingleAsync(d => d.Id == batch.Id)).Status = WebhookDeliveryStatus.Failed;
                await db.SaveChangesAsync();
                return await scope.ServiceProvider.GetRequiredService<ChannelDeliveryProcessor>().ProcessAsync(batch.Id, default);
            }
        });
        Assert.Equal(WebhookDeliveryStatus.Processed, again);
        Assert.Equal(4, await Messages(channel));
        Assert.Equal(3, await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.Id == t1.Id).Select(c => c.UnreadCount).SingleAsync()));
    }

    // ---- auto-link ----

    [Fact]
    public async Task A_new_conversation_is_linked_only_on_one_exact_contact_or_lead_match()
    {
        var channel = await NewChannel();
        var tag = Guid.NewGuid().ToString("N")[..8];
        var digits = Random.Shared.Next(100000, 999999).ToString(CultureInfo.InvariantCulture); // unlike any seeded number

        var contactByEmail = await NewContact(email: $"jane.{tag}@example.com");
        var contactByMobile = await NewContact(mobile: $"+966 (59) 1{digits[..3]}-{digits[3..]}");
        await NewContact(email: $"twin.{tag}@example.com");
        await NewContact(email: $"twin.{tag}@example.com");
        var leadOnly = await NewLead(email: $"lead.{tag}@example.com");
        await NewLead(email: $"both.{tag}@example.com");
        var contactOverLead = await NewContact(email: $"both.{tag}@example.com");
        await NewLead(phone: $"+1 555 9{digits}");
        await NewLead(phone: $"+1-555-9{digits[..3]}-{digits[3..]}");
        var convertedLead = await NewLead(email: $"converted.{tag}@example.com", converted: true);
        var cases = new (string Handle, Guid? Contact, Guid? Lead, string Why)[]
        {
            ($"JANE.{tag}@Example.com", contactByEmail, null, "one contact by e-mail, any case"),
            ($"+9665 91{digits}", contactByMobile, null, "one contact by mobile digits"),
            ($"twin.{tag}@example.com", null, null, "two contacts: ambiguous"),
            ($"lead.{tag}@example.com", null, leadOnly, "no contact, one lead"),
            ($"both.{tag}@example.com", contactOverLead, null, "a contact and a lead: the contact"),
            ($"+15559{digits}", null, null, "two leads by phone: ambiguous"),
            ($"converted.{tag}@example.com", null, null, "a converted lead is not linked"),
            ($"nobody.{tag}@example.com", null, null, "no match"),
            ("12345", null, null, "too few digits to match"),
        };
        foreach (var (handle, _, _, _) in cases)
        {
            Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, Fixture("inbound-single", channel, handle: handle,
                prefix: $"{channel.Prefix}-{handle}"))).Status);
        }

        var links = await _api.WithDb(Dev, db => db.Set<Conversation>().AsNoTracking().Where(c => c.ChannelAccountId == channel.Id)
            .ToDictionaryAsync(c => c.CustomerHandle, c => (c.ContactId, c.LeadId)));
        Assert.Equal(cases.Length, links.Count);
        foreach (var (handle, contact, lead, why) in cases)
        {
            Assert.True((contact, lead) == links[handle], $"{why}: expected {(contact, lead)}, got {links[handle]}");
        }
        Assert.NotEqual(Guid.Empty, convertedLead);
    }

    // ---- retry sweep ----

    [Fact]
    public async Task The_sweep_retries_failed_and_stale_received_deliveries_only()
    {
        var channel = await NewChannel();
        var now = DateTime.UtcNow;
        var failed = await RecordDelivery(channel, "fail", WebhookDeliveryStatus.Failed, now.AddMinutes(-3), attempts: 1, error: "database was down");
        var stale = await RecordDelivery(channel, "stale", WebhookDeliveryStatus.Received, now.AddMinutes(-5));
        var fresh = await RecordDelivery(channel, "fresh", WebhookDeliveryStatus.Received, now);                     // may still be in progress
        var exhausted = await RecordDelivery(channel, "spent", WebhookDeliveryStatus.Failed, now.AddMinutes(-9), attempts: ChannelDeliveryProcessor.MaxAttempts,
            error: "database was down");
        var generic = await RecordDelivery(channel, "generic", WebhookDeliveryStatus.Received, now.AddMinutes(-5), provider: WebhookProviders.Generic);

        await RunSweep();

        var after = await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().AsNoTracking()
            .Where(d => new[] { failed, stale, fresh, exhausted, generic }.Contains(d.Id))
            .ToDictionaryAsync(d => d.Id, d => (d.Status, d.Attempts, d.Error)));
        Assert.Equal((WebhookDeliveryStatus.Processed, 2, (string?)null), after[failed]);
        Assert.Equal((WebhookDeliveryStatus.Processed, 1, (string?)null), after[stale]);
        Assert.Equal((WebhookDeliveryStatus.Received, 0, (string?)null), after[fresh]);
        Assert.Equal((WebhookDeliveryStatus.Failed, ChannelDeliveryProcessor.MaxAttempts, (string?)"database was down"), after[exhausted]);
        Assert.Equal((WebhookDeliveryStatus.Received, 0, (string?)null), after[generic]);   // not a channel delivery
        Assert.Equal(2, await Conversations(channel));                                       // fail-t1 and stale-t1
    }

    // ---- workspaces ----

    [Fact]
    public async Task Deliveries_land_only_in_the_endpoints_workspace()
    {
        var mine = await NewChannel();
        var theirs = await NewChannel(Dev2, externalAccountId: mine.ExternalAccountId); // the same provider account id elsewhere

        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(mine, Fixture("inbound-single", mine, handle: "+15550002005"))).Status);
        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(theirs, Fixture("inbound-single", theirs with { Prefix = mine.Prefix },
            handle: "+15550002005"))).Status);

        var here = await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.ExternalThreadId == $"{mine.Prefix}-t1")
            .Select(c => c.ChannelAccountId).ToListAsync());
        var there = await _api.WithDb(Dev2, db => db.Set<Conversation>().Where(c => c.ExternalThreadId == $"{mine.Prefix}-t1")
            .Select(c => c.ChannelAccountId).ToListAsync());
        Assert.Equal(new[] { mine.Id }, here);
        Assert.Equal(new[] { theirs.Id }, there);
        Assert.Equal(1, await Messages(mine));
        Assert.Equal(1, await Messages(theirs, Dev2));

        // A delivery of one workspace is never processed by another's sweep: retrying Dev2 leaves Dev's alone.
        var pending = await RecordDelivery(mine, "pending", WebhookDeliveryStatus.Failed, DateTime.UtcNow.AddMinutes(-3), attempts: 1);
        await _api.WithServices(async sp =>
        {
            using var scope = sp.CreateScope();
            using (scope.ServiceProvider.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(Dev2))
            {
                return await scope.ServiceProvider.GetRequiredService<ChannelDeliveryProcessor>().RetryPendingAsync(default);
            }
        });
        Assert.Equal(WebhookDeliveryStatus.Failed, await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().Where(d => d.Id == pending).Select(d => d.Status).SingleAsync()));
    }

    // ---- audit ----

    [Fact]
    public async Task Incoming_messages_leave_only_the_conversations_create_in_the_audit_log()
    {
        var channel = await NewChannel();
        var sentAt = TrimToSeconds(DateTime.UtcNow.AddMinutes(-10));
        await Deliver(channel, Fixture("inbound-single", channel, handle: "+15550002006", sentAt: sentAt));
        await Deliver(channel, Fixture("inbound-batch", channel, handle: "+15550002006", otherHandle: "+15550002007",
            sentAt: sentAt.AddMinutes(1), laterAt: sentAt.AddMinutes(2)));

        var conversationIds = await _api.WithDb(Dev, db => db.Set<Conversation>().Where(c => c.ChannelAccountId == channel.Id)
            .Select(c => c.Id.ToString()).ToListAsync());
        var rows = await _api.WithDb(Dev, db => db.Set<AuditLog>().AsNoTracking().IgnoreQueryFilters()
            .Where(a => (a.EntityName == nameof(Conversation) && conversationIds.Contains(a.EntityId!))
                        || a.EntityName == nameof(ConversationMessage) || a.EntityName == nameof(WebhookDelivery))
            .ToListAsync());

        Assert.Equal(2, conversationIds.Count);
        Assert.Equal(new[] { "Create", "Create" }, rows.Select(r => r.Action));    // no Update for messages 2-4
        Assert.All(rows, r => Assert.Equal(nameof(Conversation), r.EntityName));    // no message or delivery rows
        var fields = rows.SelectMany(r => AuditCapture.ParseChanges(r.Changes)).Select(c => c.Field).ToHashSet();
        Assert.Contains("FirstResponseDueAt", fields);
        Assert.Contains("CustomerHandle", fields);
        Assert.DoesNotContain("LastMessageAt", fields);
        Assert.DoesNotContain("LastMessagePreview", fields);
        Assert.DoesNotContain("UnreadCount", fields);
        Assert.DoesNotContain("FirstInboundAt", fields);
    }

    // ---- helpers ----

    private sealed record Channel(Guid Id, string Tenant, Guid EndpointId, string Secret, string ExternalAccountId, string Prefix);

    private sealed record Delivered(Guid Id, string Status, string? Error);

    /// <summary>A sandbox endpoint (registered as an admin would) and a sandbox channel account linked to it.</summary>
    private async Task<Channel> NewChannel(string tenant = Dev, string? externalAccountId = null)
    {
        var (endpoint, secret) = tenant == Dev ? await RegisterSandboxEndpoint() : await RegisterInTenant(tenant);
        var external = externalAccountId ?? $"sbx-{Guid.NewGuid():N}";
        var id = await _api.WithDb(tenant, async db =>
        {
            var account = new ChannelAccount
            {
                Id = Guid.NewGuid(), ChannelType = ChannelType.Sandbox, Name = Prefix + "sandbox", ExternalAccountId = external,
                WebhookEndpointId = endpoint, FirstResponseSlaMinutes = Sla, Status = ChannelAccountStatus.Connected, CreatedBy = "0",
            };
            db.Add(account);
            await db.SaveChangesAsync();
            return account.Id;
        });
        return new Channel(id, tenant, endpoint, secret, external, Guid.NewGuid().ToString("N")[..10]);
    }

    private async Task<(Guid Id, string Secret)> RegisterSandboxEndpoint()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{Dev}/CRM/Webhooks/v1")
        {
            Content = JsonContent.Create(new { name = "t-ing sandbox", provider = "sandbox" }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _admin);
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var json = await Json(response);
        Assert.StartsWith("/api/webhooks/sandbox/", json.RootElement.GetProperty("endpoint").GetProperty("url").GetString());
        return (json.RootElement.GetProperty("endpoint").GetProperty("id").GetGuid(), json.RootElement.GetProperty("secret").GetString()!);
    }

    private Task<(Guid Id, string Secret)> RegisterInTenant(string tenant) =>
        _api.WithServices(async sp =>
        {
            var (errors, registered) = await sp.GetRequiredService<WebhookService>()
                .RegisterAsync(tenant, "t-ing-admin", new RegisterWebhookRequest("t-ing sandbox", WebhookProviders.Sandbox), default);
            Assert.Null(errors);
            return (registered!.Endpoint.Id, registered.Secret);
        });

    /// <summary>A recorded payload with this test's account, ids and times filled in.</summary>
    private static string Fixture(string name, Channel channel, string handle, string? otherHandle = null, DateTime? sentAt = null,
        DateTime? laterAt = null, string? prefix = null)
    {
        static string Iso(DateTime t) => t.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
        var text = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "Sandbox", name + ".json"));
        var at = sentAt ?? TrimToSeconds(DateTime.UtcNow.AddMinutes(-1));
        return text
            .Replace("{{accountId}}", channel.ExternalAccountId)
            .Replace("{{prefix}}", prefix ?? channel.Prefix)
            .Replace("{{handle}}", handle)
            .Replace("{{otherHandle}}", otherHandle ?? "+15550009999")
            .Replace("{{sentAt}}", Iso(at))
            .Replace("{{laterAt}}", Iso(laterAt ?? at.AddMinutes(1)));
    }

    /// <summary>POSTs a signed delivery to the channel's endpoint; returns the delivery as stored.</summary>
    private async Task<Delivered> Deliver(Channel channel, string payload)
    {
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        var signature = "v1=" + WebhookSignature.Compute(channel.Secret, timestamp, Encoding.UTF8.GetBytes(payload));
        using var request = Request(channel.EndpointId, payload, timestamp, signature);
        using var response = await _client.SendAsync(request);
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.Accepted, body);
        using var json = JsonDocument.Parse(body);
        var id = json.RootElement.GetProperty("deliveryId").GetGuid();
        var status = json.RootElement.GetProperty("status").GetString()!;
        var stored = await _api.WithDb(channel.Tenant, db => db.Set<WebhookDelivery>().AsNoTracking().SingleAsync(d => d.Id == id));
        Assert.Equal(stored.Status, status);
        return new Delivered(id, stored.Status, stored.Error);
    }

    private static HttpRequestMessage Request(Guid endpoint, string payload, string timestamp, string signature)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/sandbox/{endpoint}")
        {
            Content = new StringContent(payload, Encoding.UTF8, "application/json"),
        };
        request.Headers.Add(WebhookSignature.TimestampHeader, timestamp);
        request.Headers.Add(WebhookSignature.SignatureHeader, signature);
        return request;
    }

    /// <summary>A delivery as an earlier receipt left it (the sweep's input), for the single fixture.</summary>
    private Task<Guid> RecordDelivery(Channel channel, string name, string status, DateTime receivedAt, int attempts = 0, string? error = null,
        string provider = WebhookProviders.Sandbox) =>
        _api.WithDb(channel.Tenant, async db =>
        {
            var payload = Fixture("inbound-single", channel, handle: "+15550002100", prefix: $"{channel.Prefix}-{name}");
            var delivery = new WebhookDelivery
            {
                Id = Guid.NewGuid(), EndpointId = channel.EndpointId, Provider = provider, ReceivedAt = receivedAt,
                SignedAt = new DateTimeOffset(receivedAt).ToUnixTimeSeconds(),
                SignatureHash = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant(),
                PayloadSha256 = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant(),
                Payload = payload, Status = status, Attempts = attempts, Error = error, CreatedBy = "0",
            };
            db.Add(delivery);
            await db.SaveChangesAsync();
            return delivery.Id;
        });

    /// <summary>The Hangfire job, as it runs every minute: every active tenant.</summary>
    private Task<int> RunSweep() => _api.WithServices(async sp =>
    {
        await sp.GetRequiredService<CRM.BackgroundServices>().RetryChannelDeliveries();
        return 0;
    });

    private Task<Guid> NewContact(string? email = null, string? mobile = null) =>
        _api.WithDb(Dev, async db =>
        {
            var contact = new CRM.Models.Contact(null, null, null, Prefix + "contact", email, null, null, null, null, null)
            {
                Id = Guid.NewGuid(), CreatedBy = "0",
            };
            contact.Email = email;
            contact.Mobile = mobile;
            db.Add(contact);
            await db.SaveChangesAsync();
            return contact.Id;
        });

    private Task<Guid> NewLead(string? email = null, string? phone = null, bool converted = false) =>
        _api.WithDb(Dev, async db =>
        {
            var ctor = typeof(CRM.Models.Lead).GetConstructors().OrderByDescending(c => c.GetParameters().Length).First();
            var nullability = new System.Reflection.NullabilityInfoContext();
            var args = ctor.GetParameters()
                .Select(p => p.ParameterType == typeof(string)
                        ? nullability.Create(p).WriteState == System.Reflection.NullabilityState.Nullable ? null : (object)"t-ing"
                    : p.ParameterType.IsValueType && Nullable.GetUnderlyingType(p.ParameterType) is null ? Activator.CreateInstance(p.ParameterType)
                    : null)
                .ToArray();
            var lead = (CRM.Models.Lead)ctor.Invoke(args);
            lead.Id = Guid.NewGuid();
            lead.CreatedBy = "0";
            lead.Company = Prefix + "lead";
            lead.Email = email;
            lead.Phone = phone;
            lead.IsConverted = converted;
            db.Add(lead);
            await db.SaveChangesAsync();
            return lead.Id;
        });

    private Task<int> Deliveries(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == channel.EndpointId));

    private Task<int> Conversations(Channel channel) =>
        _api.WithDb(channel.Tenant, db => db.Set<Conversation>().CountAsync(c => c.ChannelAccountId == channel.Id));

    private Task<int> Messages(Channel channel, string? tenant = null) =>
        _api.WithDb(tenant ?? channel.Tenant, db => db.Set<ConversationMessage>().CountAsync(m => m.ChannelAccountId == channel.Id));

    private static DateTime TrimToSeconds(DateTime t) => new(t.Ticks - t.Ticks % TimeSpan.TicksPerSecond, DateTimeKind.Utc);

    private static DateTime? Utc(DateTime? t) => t is { } v ? DateTime.SpecifyKind(v, DateTimeKind.Utc) : null;

    private static async Task<JsonDocument> Json(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync());
}
