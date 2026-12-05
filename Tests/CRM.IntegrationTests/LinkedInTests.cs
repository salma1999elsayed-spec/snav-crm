using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CRM.Conversations;
using CRM.Conversations.LinkedIn;
using CRM.Webhooks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with LinkedIn's client secret configured and its REST API replaced by <see cref="FakeGraphApi"/>.</summary>
public sealed class LinkedInApiFactory : CrmApiFactory
{
    public const string ClientSecret = "test-linkedin-client-secret-0123456789";
    public const string ApiBase = "https://api.linkedin.test";

    public FakeGraphApi Api { get; } = new();

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["LinkedIn__ClientSecret"] = ClientSecret,
        ["LinkedIn__ApiBaseUrl"] = ApiBase,
        ["LinkedIn__ApiVersion"] = "202411",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureServices(services => services.AddHttpClient(LinkedInChannelProvider.HttpClientName)
            .ConfigurePrimaryHttpMessageHandler(() => Api));
    }
}

/// <summary>
/// Omnichannel step A11: LinkedIn. Recorded payloads (Fixtures/LinkedIn) posted to the workspace's "linkedin" webhook
/// endpoint, signed with the endpoint's secret or LinkedIn's X-LI-Signature; LinkedIn's GET challenge; messages and Lead
/// Gen forms normalized (auto-link and create-lead by the form's e-mail); replies through the (fake) REST API with
/// retry classification; health; channel admin rules; workspace isolation. Test channels are "t-li …", removed before
/// and after each test in both dev tenants.
/// </summary>
public sealed class LinkedInTests : IClassFixture<LinkedInApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Prefix = "t-li ";
    private const string Token = "AQX-linkedin-test-token-0001";

    private readonly LinkedInApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = Guid.NewGuid().ToString("N")[..8];
    private readonly List<Guid> _leads = new();
    private int _deliveries;

    public LinkedInTests(LinkedInApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public Task InitializeAsync()
    {
        _api.Api.Reset();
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
                db.RemoveRange(await db.Set<CRM.Models.Lead>().Where(l => _leads.Contains(l.Id)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- webhooks ----

    [Fact]
    public async Task Deliveries_are_signed_with_the_endpoint_secret_or_X_LI_Signature_and_stored_once()
    {
        var channel = await NewChannel(Dev);
        var payload = Messages(channel, "sig");

        using (var unsigned = await Post(channel, payload, timestamp: null, signature: null))
        {
            Assert.Equal((HttpStatusCode.Unauthorized, "MissingSignature"), (unsigned.StatusCode, await Title(unsigned)));
        }
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        using (var forged = await Post(channel, payload, now, "v1=" + new string('0', 64)))
        {
            Assert.Equal((HttpStatusCode.Unauthorized, "InvalidSignature"), (forged.StatusCode, await Title(forged)));
        }
        using (var forgedLi = await PostLinkedIn(channel, payload, "hmacsha256=" + new string('a', 64)))
        {
            Assert.Equal((HttpStatusCode.Unauthorized, "InvalidSignature"), (forgedLi.StatusCode, await Title(forgedLi)));
        }
        Assert.Equal(0, await _api.WithDb(Dev, db => db.Set<WebhookDelivery>().CountAsync(d => d.EndpointId == channel.EndpointId)));

        // LinkedIn's own signature (the app's client secret over the raw body).
        var signature = "hmacsha256=" + LinkedInChannelProvider.Sign(LinkedInApiFactory.ClientSecret, Encoding.UTF8.GetBytes(payload));
        using (var signed = await PostLinkedIn(channel, payload, signature))
        {
            Assert.Equal(HttpStatusCode.Accepted, signed.StatusCode);
            Assert.Equal(WebhookDeliveryStatus.Processed, (await Json(signed)).RootElement.GetProperty("status").GetString());
        }
        using (var replay = await PostLinkedIn(channel, payload, signature))
        {
            Assert.Equal((HttpStatusCode.Unauthorized, "ReplayedDelivery"), (replay.StatusCode, await Title(replay)));
        }

        // The same events again, signed with the endpoint's secret: stored once, by their message ids.
        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, payload)).Status);
        var message = Assert.Single(await StoredMessages(channel)); // the echo and the read receipt are not messages
        Assert.Equal($"{channel.Run}-sig-1", message.ExternalMessageId);

        // A linkedin URL with another provider's endpoint is unknown.
        var (emailEndpoint, _) = await RegisterEndpoint(Dev, "email");
        using var wrong = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/linkedin/{emailEndpoint}") { Content = new StringContent(payload) };
        wrong.Headers.Add(LinkedInChannelProvider.SignatureHeader, signature);
        using var wrongResponse = await _client.SendAsync(wrong);
        Assert.Equal(HttpStatusCode.NotFound, wrongResponse.StatusCode);
    }

    [Fact]
    public async Task LinkedIns_challenge_is_answered_for_active_linkedin_endpoints()
    {
        var channel = await NewChannel(Dev);
        using (var response = await _client.GetAsync($"/api/webhooks/linkedin/{channel.EndpointId}?challengeCode=chal-{_run}"))
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var body = (await Json(response)).RootElement;
            Assert.Equal($"chal-{_run}", body.GetProperty("challengeCode").GetString());
            Assert.Equal(LinkedInChannelProvider.Sign(LinkedInApiFactory.ClientSecret, Encoding.UTF8.GetBytes($"chal-{_run}")),
                body.GetProperty("challengeResponse").GetString());
        }
        using (var missing = await _client.GetAsync($"/api/webhooks/linkedin/{channel.EndpointId}"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        }
        var (emailEndpoint, _) = await RegisterEndpoint(Dev, "email");
        foreach (var unknown in new[] { Guid.NewGuid(), emailEndpoint })
        {
            using var response = await _client.GetAsync($"/api/webhooks/linkedin/{unknown}?challengeCode=x");
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        using (await Send(HttpMethod.Delete, $"/api/{Dev}/CRM/Webhooks/v1/{channel.EndpointId}", null)) { }
        using var revoked = await _client.GetAsync($"/api/webhooks/linkedin/{channel.EndpointId}?challengeCode=x");
        Assert.Equal(HttpStatusCode.NotFound, revoked.StatusCode);
    }

    // ---- inbound ----

    [Fact]
    public async Task Messages_become_a_conversation_per_LinkedIn_thread_and_bad_payloads_are_rejected()
    {
        var channel = await NewChannel(Dev);
        var memberDigits = "70" + Random.Shared.NextInt64(100_000_000, 999_999_999).ToString(CultureInfo.InvariantCulture);
        var member = $"urn:li:person:{memberDigits}";
        // A contact whose phone is the member id's digits: a URN is not a phone number, nothing is linked.
        await NewContact(Dev, email: null, phone: memberDigits);
        var sentAt = DateTimeOffset.UtcNow.AddMinutes(-3);
        sentAt = DateTimeOffset.FromUnixTimeMilliseconds(sentAt.ToUnixTimeMilliseconds());

        Assert.Equal(WebhookDeliveryStatus.Processed, (await Deliver(channel, Messages(channel, "in", member, sentAt))).Status);
        var conversation = await SingleConversation(channel);
        Assert.Equal(($"urn:li:messagingThread:{channel.Run}-in", member, "Jane Doe"),
            (conversation.ExternalThreadId, conversation.CustomerHandle, conversation.CustomerDisplayName));
        Assert.Equal((null, null, null), (conversation.ContactId, conversation.LeadId, conversation.CustomerEmail));
        var message = Assert.Single(await StoredMessages(channel));
        Assert.Equal(("Hi, do you ship to Riyadh?\n[image]", member, sentAt.UtcDateTime),
            (message.Body, message.SenderHandle, DateTime.SpecifyKind(message.CreatedAt, DateTimeKind.Utc)));

        var mismatch = await Deliver(channel, Messages(channel, "x").Replace($"\"organizationUrn\": \"{channel.Urn}\"", "\"organizationUrn\": \"urn:li:organization:999\""));
        Assert.Equal(WebhookDeliveryStatus.Rejected, mismatch.Status);
        Assert.StartsWith("AccountMismatch", mismatch.Error);
        var noId = await Deliver(channel, Messages(channel, "y").Replace("\"messageId\": ", "\"messageKey\": "));
        Assert.Equal("PayloadInvalid: events[0].messageId (or eventId) is required.", noId.Error);
        var noOrg = await Deliver(channel, Messages(channel, "z").Replace(channel.Urn, "acme"));
        Assert.StartsWith("PayloadInvalid: organizationUrn must be", noOrg.Error);
        Assert.Single(await StoredMessages(channel));
    }

    [Fact]
    public async Task Lead_gen_forms_link_by_their_email_and_create_a_LinkedIn_lead()
    {
        var channel = await NewChannel(Dev);

        // 1. A known contact's e-mail (in another case): the conversation links to the contact.
        var known = Email("known");
        var contact = await NewContact(Dev, known.ToUpperInvariant());
        var member = Member("known");
        await Deliver(channel, LeadGen(channel, "lg1", member, known));
        var linked = await SingleConversation(channel);
        Assert.Equal((member, member, known, contact), (linked.ExternalThreadId, linked.CustomerHandle, linked.CustomerEmail, linked.ContactId));
        Assert.Equal("Omar Haddad", linked.CustomerDisplayName);
        Assert.Equal($"[Lead Gen form] Request a demo\nEmail: {known}\nCompany: Haddad Trading\nTeam size: 11-50",
            Assert.Single(await StoredMessages(channel)).Body);

        // 2. A new member with a new e-mail: create-lead takes the form's e-mail (no phone from the URN's digits) and the channel.
        var fresh = Email("fresh");
        var digitsMember = "urn:li:person:70123456789" + Random.Shared.Next(10, 99).ToString(CultureInfo.InvariantCulture);
        await Deliver(channel, LeadGen(channel, "lg2", digitsMember, fresh));
        var second = await Conversation(channel, digitsMember);
        Assert.Null(second.ContactId);
        var lead = await CreateLead(second.Id);
        Assert.Equal(("Omar", "Haddad", fresh, null, "LinkedIn"), (lead.FirstName, lead.LastName, lead.Email, lead.Phone, lead.SourceChannel));

        // 3. A form without a LinkedIn member: the e-mail is the handle.
        var noMember = Email("nomember");
        await Deliver(channel, LeadGen(channel, "lg3", null, noMember));
        var byEmail = await Conversation(channel, noMember);
        Assert.Equal((noMember, noMember), (byEmail.ExternalThreadId, byEmail.CustomerEmail));

        // 4. A member's first form had no e-mail; a later one does: the conversation links then.
        var later = Email("later");
        var laterMember = Member("later");
        await Deliver(channel, LeadGen(channel, "lg4a", laterMember, null));
        var laterContact = await NewContact(Dev, later);
        await Deliver(channel, LeadGen(channel, "lg4b", laterMember, later));
        var laterConversation = await Conversation(channel, laterMember);
        Assert.Equal((later, laterContact), (laterConversation.CustomerEmail, laterConversation.ContactId));
        Assert.Equal(2, (await StoredMessages(channel, laterConversation.Id)).Count);

        // The same form again (LinkedIn retries): stored once, by its event id.
        await Deliver(channel, LeadGen(channel, "lg1", member, known));
        Assert.Equal(5, (await StoredMessages(channel)).Count);
    }

    // ---- outbound ----

    [Fact]
    public async Task Replies_go_to_the_messages_API_and_failures_are_classified()
    {
        var channel = await NewChannel(Dev);
        var member = Member("reply");
        await Deliver(channel, Messages(channel, "r", member));
        var conversation = await SingleConversation(channel);
        HttpRequestMessage? seen = null;
        _api.Api.Respond = request =>
        {
            seen = request;
            var created = new HttpResponseMessage(HttpStatusCode.Created) { Content = new StringContent(string.Empty) };
            created.Headers.Add("x-restli-id", $"urn:li:message:OUT-{_run}");
            return created;
        };

        var reply = await Reply(conversation.Id, "Yes, we ship to Riyadh in 3 days.");
        Assert.Equal("Sent", reply.GetProperty("deliveryStatus").GetString());
        var call = Assert.Single(_api.Api.Calls);
        Assert.Equal((HttpMethod.Post, $"{LinkedInApiFactory.ApiBase}/rest/messages", Token), (call.Method, call.Url, call.Bearer));
        Assert.Equal(("202411", "2.0.0"), (seen!.Headers.GetValues("LinkedIn-Version").Single(), seen.Headers.GetValues("X-Restli-Protocol-Version").Single()));
        var body = JsonDocument.Parse(call.Body!).RootElement;
        Assert.Equal((channel.Urn, member, "Yes, we ship to Riyadh in 3 days.", conversation.ExternalThreadId),
            (body.GetProperty("author").GetString(), body.GetProperty("recipients")[0].GetString(), body.GetProperty("body").GetString(),
                body.GetProperty("thread").GetString()));
        var stored = await _api.WithDb(Dev, db => db.Set<ConversationMessage>().AsNoTracking()
            .SingleAsync(m => m.ConversationId == conversation.Id && m.Direction == MessageDirection.Outbound));
        Assert.Equal($"urn:li:message:OUT-{_run}", stored.ExternalMessageId);

        foreach (var (status, retried, says) in new[]
                 {
                     (HttpStatusCode.Unauthorized, false, "not valid or has expired"),
                     (HttpStatusCode.Forbidden, false, "not allowed"),
                     (HttpStatusCode.NotFound, false, "not found on LinkedIn"),
                     (HttpStatusCode.UnprocessableEntity, false, "Recipient cannot be messaged"),
                     (HttpStatusCode.TooManyRequests, true, "too many requests"),
                     (HttpStatusCode.InternalServerError, true, "Recipient cannot be messaged"),
                     (HttpStatusCode.ServiceUnavailable, true, "Recipient cannot be messaged"),
                 })
        {
            _api.Api.Respond = _ => FakeGraphApi.Json(status, $$"""{"status":{{(int)status}},"code":"SOME_CODE","message":"Recipient cannot be messaged"}""");
            var failed = await Reply(conversation.Id, $"Reply for {(int)status}");
            Assert.Equal("Failed", failed.GetProperty("deliveryStatus").GetString());
            var error = failed.GetProperty("errorMessage").GetString()!;
            Assert.Contains(says, error);
            Assert.Contains($"(HTTP {(int)status}, SOME_CODE)", error);
            Assert.Equal(retried, failed.GetProperty("nextAttemptAt").ValueKind != JsonValueKind.Null);
        }

        _api.Api.Respond = _ => throw new TaskCanceledException("timed out");
        var slow = await Reply(conversation.Id, "Reply when LinkedIn is slow");
        Assert.Equal(("LinkedIn did not answer in time.", true),
            (slow.GetProperty("errorMessage").GetString(), slow.GetProperty("nextAttemptAt").ValueKind != JsonValueKind.Null));
        _api.Api.Respond = _ => throw new HttpRequestException("no route");
        var down = await Reply(conversation.Id, "Reply when LinkedIn is down");
        Assert.Equal(("LinkedIn could not be reached.", true),
            (down.GetProperty("errorMessage").GetString(), down.GetProperty("nextAttemptAt").ValueKind != JsonValueKind.Null));

        // Refused before any call: too long, or no member to write to (a form with only an e-mail).
        _api.Api.Reset();
        var tooLong = await Reply(conversation.Id, new string('x', LinkedInChannelProvider.MaxTextLength + 1));
        Assert.Equal(("Failed", JsonValueKind.Null), (tooLong.GetProperty("deliveryStatus").GetString(), tooLong.GetProperty("nextAttemptAt").ValueKind));
        var email = Email("only");
        await Deliver(channel, LeadGen(channel, "lg", null, email));
        var formOnly = await Reply((await Conversation(channel, email)).Id, "Thanks for your interest");
        Assert.Equal(JsonValueKind.Null, formOnly.GetProperty("nextAttemptAt").ValueKind);
        Assert.Contains("reply by e-mail", formOnly.GetProperty("errorMessage").GetString());
        Assert.Empty(_api.Api.Calls);
    }

    // ---- channel admin ----

    [Fact]
    public async Task Health_reads_the_organization_or_member_and_the_channel_has_rules_of_its_own()
    {
        var channel = await NewChannel(Dev);
        var view = await View(channel);
        Assert.Equal(("Disconnected", "linkedin", JsonValueKind.Null), (view.GetProperty("status").GetString(),
            view.GetProperty("webhookProvider").GetString(), view.GetProperty("callbackUrl").ValueKind));

        Assert.Equal(("Connected", JsonValueKind.Null), await Health(channel));
        var call = Assert.Single(_api.Api.Calls);
        Assert.Equal((HttpMethod.Get, $"{LinkedInApiFactory.ApiBase}/rest/organizations/{channel.Urn["urn:li:organization:".Length..]}", Token),
            (call.Method, call.Url, call.Bearer));

        _api.Api.Respond = _ => FakeGraphApi.Json(HttpStatusCode.Unauthorized, """{"status":401,"code":"EXPIRED_ACCESS_TOKEN","message":"The token used in the request has expired"}""");
        Assert.Equal(("Error", JsonValueKind.String), await Health(channel));
        Assert.Contains("expired (HTTP 401, EXPIRED_ACCESS_TOKEN)", (await View(channel)).GetProperty("lastError").GetString());

        // A member account: the token's member must be it.
        using (var person = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", new { externalAccountId = "urn:li:person:AbC-123_x" })) { }
        _api.Api.Respond = _ => FakeGraphApi.Json(HttpStatusCode.OK, """{"id":"AbC-123_x","localizedFirstName":"Sam"}""");
        Assert.Equal(("Connected", JsonValueKind.Null), await Health(channel));
        Assert.Equal($"{LinkedInApiFactory.ApiBase}/v2/me", _api.Api.Calls[^1].Url);
        _api.Api.Respond = _ => FakeGraphApi.Json(HttpStatusCode.OK, """{"id":"someone-else"}""");
        Assert.Equal(("Error", JsonValueKind.String), await Health(channel));

        using (var cleared = await Send(HttpMethod.Put, $"/api/{Dev}/CRM/Channels/v1/{channel.Id}", new { clearCredentials = true })) { }
        Assert.Equal(("Disconnected", JsonValueKind.String), await Health(channel));

        // The account id is a URN; a LinkedIn channel links only a linkedin endpoint, and another type not a linkedin one.
        foreach (var bad in new[] { "2414183", "acme-corp", "urn:li:company:2414183", "urn:li:organization:" })
        {
            using var refused = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1", new { channelType = "LinkedIn", name = Prefix + "bad", externalAccountId = bad });
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            Assert.Contains("urn:li:organization:12345", await refused.Content.ReadAsStringAsync());
        }
        var (emailEndpoint, _) = await RegisterEndpoint(Dev, "email");
        using (var wrongEndpoint = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1",
                   new { channelType = "LinkedIn", name = Prefix + "wrong", externalAccountId = channel.Urn, webhookEndpointId = emailEndpoint }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, wrongEndpoint.StatusCode);
            Assert.Contains("needs a 'linkedin' webhook endpoint", await wrongEndpoint.Content.ReadAsStringAsync());
        }
        var (linkedinEndpoint, _) = await RegisterEndpoint(Dev, "linkedin");
        using (var emailChannel = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Channels/v1",
                   new { channelType = "Email", name = Prefix + "mail", externalAccountId = $"m{_run}@acme.test", webhookEndpointId = linkedinEndpoint }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, emailChannel.StatusCode);
        }
    }

    [Fact]
    public async Task Each_workspace_gets_only_what_its_own_endpoint_receives()
    {
        var mine = await NewChannel(Dev);
        var theirs = await NewChannel(Dev2, mine.Urn); // the same company page in two workspaces: each has its own endpoint
        await Deliver(mine, Messages(mine, "iso"));
        Assert.Single(await StoredMessages(mine));
        Assert.Empty(await StoredMessages(theirs));

        // Their endpoint does not take a delivery signed with my endpoint's secret.
        var payload = Messages(mine, "iso2");
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        using (var crossed = await Post(theirs, payload, now, "v1=" + WebhookSignature.Compute(mine.Secret, now, Encoding.UTF8.GetBytes(payload))))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, crossed.StatusCode);
        }
        // Their staff do not see my conversation.
        var id = (await SingleConversation(mine)).Id;
        using var other = await Send(HttpMethod.Get, $"/api/{Dev2}/CRM/Conversations/v1/{id}", null, Dev2);
        Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
        Assert.Empty(await StoredMessages(theirs));
    }

    // ---- helpers ----

    private sealed record Channel(Guid Id, string Tenant, string Urn, Guid EndpointId, string Secret, string Run);

    private sealed record Delivered(Guid Id, string Status, string? Error);

    private string Admin(string tenant) => _api.Token(tenant, userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    private string Email(string name) => $"{name}.{_run}@li-customer.test";

    private string Member(string name) => $"urn:li:person:{name}-{_run}";

    private async Task<Channel> NewChannel(string tenant, string? urn = null)
    {
        var (endpoint, secret) = await RegisterEndpoint(tenant, "linkedin");
        urn ??= "urn:li:organization:" + Random.Shared.NextInt64(1_000_000, 9_999_999_999).ToString(CultureInfo.InvariantCulture);
        using var created = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Channels/v1", new
        {
            channelType = "LinkedIn", name = Prefix + urn, externalAccountId = urn, credentials = Token, webhookEndpointId = endpoint,
            firstResponseSlaMinutes = 60,
        }, tenant);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var view = (await Json(created)).RootElement;
        return new Channel(view.GetProperty("id").GetGuid(), tenant, view.GetProperty("externalAccountId").GetString()!, endpoint, secret,
            $"{_run}{Guid.NewGuid():N}"[..16]);
    }

    private async Task<(Guid Id, string Secret)> RegisterEndpoint(string tenant, string provider)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Webhooks/v1", new { name = Prefix + provider, provider }, tenant);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = (await Json(response)).RootElement;
        return (body.GetProperty("endpoint").GetProperty("id").GetGuid(), body.GetProperty("secret").GetString()!);
    }

    private Task<Guid> NewContact(string tenant, string? email, string? phone = null) =>
        _api.WithDb(tenant, async db =>
        {
            var contact = new CRM.Models.Contact(null, null, null, Prefix + "contact", email, null, null, null, null, null)
            {
                Id = Guid.NewGuid(), CreatedBy = "0", Phone = phone,
            };
            db.Add(contact);
            await db.SaveChangesAsync();
            return contact.Id;
        });

    private async Task<CRM.Models.Lead> CreateLead(Guid conversationId)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversationId}/create-lead", new { company = "Haddad Trading" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var leadId = (await Json(response)).RootElement.GetProperty("leadId").GetGuid();
        _leads.Add(leadId);
        return await _api.WithDb(Dev, db => db.Set<CRM.Models.Lead>().AsNoTracking().SingleAsync(l => l.Id == leadId));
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

    private async Task<JsonElement> Reply(Guid conversationId, string text)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversationId}/replies", new { text });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await Json(response)).RootElement.Clone();
    }

    /// <summary>Signed with the endpoint's secret (MyCRM's generic signature); each delivery a distinct signed request.</summary>
    private async Task<Delivered> Deliver(Channel channel, string payload)
    {
        var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        payload += new string(' ', Interlocked.Increment(ref _deliveries));
        var signature = "v1=" + WebhookSignature.Compute(channel.Secret, timestamp, Encoding.UTF8.GetBytes(payload));
        using var response = await Post(channel, payload, timestamp, signature);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        var id = (await Json(response)).RootElement.GetProperty("deliveryId").GetGuid();
        return await _api.WithDb(channel.Tenant, db => db.Set<WebhookDelivery>().AsNoTracking().Where(d => d.Id == id)
            .Select(d => new Delivered(d.Id, d.Status, d.Error)).SingleAsync());
    }

    private Task<HttpResponseMessage> Post(Channel channel, string payload, string? timestamp, string? signature)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/linkedin/{channel.EndpointId}")
        {
            Content = new StringContent(payload, Encoding.UTF8, "application/json"),
        };
        if (timestamp is not null) request.Headers.Add(WebhookSignature.TimestampHeader, timestamp);
        if (signature is not null) request.Headers.Add(WebhookSignature.SignatureHeader, signature);
        return _client.SendAsync(request);
    }

    private Task<HttpResponseMessage> PostLinkedIn(Channel channel, string payload, string signature)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/linkedin/{channel.EndpointId}")
        {
            Content = new StringContent(payload, Encoding.UTF8, "application/json"),
        };
        request.Headers.Add(LinkedInChannelProvider.SignatureHeader, signature);
        return _client.SendAsync(request);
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

    private Task<Conversation> Conversation(Channel channel, string handle) =>
        _api.WithDb(channel.Tenant, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel.Id && c.CustomerHandle == handle));

    private Task<List<ConversationMessage>> StoredMessages(Channel channel, Guid? conversationId = null) =>
        _api.WithDb(channel.Tenant, db => db.Set<ConversationMessage>().AsNoTracking()
            .Where(m => m.ChannelAccountId == channel.Id && m.Direction == MessageDirection.Inbound
                        && (conversationId == null || m.ConversationId == conversationId))
            .OrderBy(m => m.CreatedAt).ToListAsync());

    private string Messages(Channel channel, string tag, string? member = null, DateTimeOffset? sentAt = null) =>
        Fixture("inbound-messages").Replace("{{ORG}}", channel.Urn).Replace("{{MSG}}", $"{channel.Run}-{tag}")
            .Replace("{{THREAD}}", $"{channel.Run}-{tag}").Replace("{{MEMBER}}", member ?? Member(tag))
            .Replace("{{SENT_MS}}", (sentAt ?? DateTimeOffset.UtcNow.AddMinutes(-1)).ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture));

    private string LeadGen(Channel channel, string tag, string? member, string? email)
    {
        var json = Fixture("lead-gen-form").Replace("{{ORG}}", channel.Urn).Replace("{{MSG}}", $"{channel.Run}-{tag}")
            .Replace("{{SENT_ISO}}", DateTime.UtcNow.AddMinutes(-2).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture));
        json = member is null ? json.Replace("\"memberUrn\": \"{{MEMBER}}\",", string.Empty) : json.Replace("{{MEMBER}}", member);
        return email is null ? json.Replace("\"senderEmail\": \"{{EMAIL}}\",", string.Empty) : json.Replace("{{EMAIL}}", email);
    }

    private static string Fixture(string name) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "LinkedIn", name + ".json"));

    private static async Task<string?> Title(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.TryGetProperty("title", out var title) ? title.GetString() : null;

    private static async Task<JsonDocument> Json(HttpResponseMessage response) => JsonDocument.Parse(await response.Content.ReadAsStringAsync());
}

/// <summary>Without LinkedIn's client secret: no challenge, and X-LI-Signature is refused (the generic signature still works).</summary>
public sealed class LinkedInUnconfiguredTests : IClassFixture<CrmApiFactory>
{
    private readonly CrmApiFactory _api;

    public LinkedInUnconfiguredTests(CrmApiFactory api) => _api = api;

    [Fact]
    public async Task The_challenge_is_unknown_and_LinkedIns_signature_is_refused()
    {
        var client = _api.CreateClient();
        using var register = new HttpRequestMessage(HttpMethod.Post, $"/api/{CrmApiFactory.DevTenant}/CRM/Webhooks/v1")
        {
            Content = JsonContent.Create(new { name = "t-li unconfigured", provider = "linkedin" }),
        };
        register.Headers.Authorization = new AuthenticationHeaderValue("Bearer",
            _api.Token(CrmApiFactory.DevTenant, userId: CrmApiFactory.ManagerId, roles: "CRM.Admin"));
        using var registered = await client.SendAsync(register);
        Assert.Equal(HttpStatusCode.Created, registered.StatusCode);
        var endpoint = JsonDocument.Parse(await registered.Content.ReadAsStringAsync()).RootElement.GetProperty("endpoint").GetProperty("id").GetGuid();

        using (var challenge = await client.GetAsync($"/api/webhooks/linkedin/{endpoint}?challengeCode=abc"))
        {
            Assert.Equal(HttpStatusCode.NotFound, challenge.StatusCode);
        }
        using var post = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/linkedin/{endpoint}") { Content = new StringContent("{}") };
        post.Headers.Add(LinkedInChannelProvider.SignatureHeader, "hmacsha256=" + LinkedInChannelProvider.Sign("guess", Encoding.UTF8.GetBytes("{}")));
        using var refused = await client.SendAsync(post);
        Assert.Equal(HttpStatusCode.Unauthorized, refused.StatusCode);
        Assert.Contains("SignatureNotConfigured", await refused.Content.ReadAsStringAsync());
    }
}
