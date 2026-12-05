using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Conversations;
using Lead = CRM.Models.Lead;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step A4: the staff conversations API (Conversations/v1). The team: the manager and their rep (the rep reports to
/// the manager); an outsider (a staff user in neither's team); a CRM admin. Every test makes its own channel accounts
/// ("t-a4 …") and conversations, tagged with a run prefix in the customer handle; all are removed afterwards.
/// </summary>
public sealed class ConversationsEndpointTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Manager = CrmApiFactory.ManagerId;
    private const string Rep = CrmApiFactory.RepId;
    private const string ChannelPrefix = "t-a4 ";

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _outsider = Guid.NewGuid().ToString();
    private readonly string _run = $"a4{Guid.NewGuid():N}"[..12];
    private readonly List<Guid> _leads = new();
    private readonly List<Guid> _cases = new();
    private readonly List<Guid> _orders = new();
    private readonly List<Guid> _accounts = new();

    public ConversationsEndpointTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string ManagerToken => _api.Token(userId: Manager);
    private string RepToken => _api.Token(userId: Rep);
    private string OutsiderToken => _api.Token(userId: _outsider);
    private string AdminToken => _api.Token(userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

    public System.Threading.Tasks.Task InitializeAsync() => System.Threading.Tasks.Task.CompletedTask;

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        await _api.WithDb(async db =>
        {
            var channels = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(ChannelPrefix)).Select(a => a.Id).ToListAsync();
            db.RemoveRange(await db.Set<Conversation>().Where(c => channels.Contains(c.ChannelAccountId)).ToListAsync()); // messages cascade
            db.RemoveRange(await db.Set<Lead>().Where(l => _leads.Contains(l.Id)).ToListAsync());
            await db.SaveChangesAsync();
            db.RemoveRange(await db.Set<CRM.Models.Case>().Where(c => _cases.Contains(c.Id)).ToListAsync());
            db.RemoveRange(await db.Set<CRM.Models.Order>().Where(o => _orders.Contains(o.Id)).ToListAsync());
            db.RemoveRange(await db.Set<CRM.Models.Contact>().Where(c => c.AccountId != null && _accounts.Contains(c.AccountId.Value)).ToListAsync());
            await db.SaveChangesAsync();
            db.RemoveRange(await db.Set<CRM.Models.Account>().Where(a => _accounts.Contains(a.Id)).ToListAsync());
            await db.SaveChangesAsync();
            db.RemoveRange(await db.Set<ChannelAccount>().Where(a => channels.Contains(a.Id)).ToListAsync());
            return await db.SaveChangesAsync();
        });
    }

    [Fact]
    public async Task Staff_tokens_only()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var id = await Conversation(channel, "anyone", owner: null);
        using (var anonymous = await Send(HttpMethod.Get, Dev, "Conversations/v1", null))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        var portal = _api.Token(userType: "PortalCustomer", userId: Guid.NewGuid().ToString());
        foreach (var (method, path) in new[] { (HttpMethod.Get, "Conversations/v1"), (HttpMethod.Get, $"Conversations/v1/{id}"),
                     (HttpMethod.Post, $"Conversations/v1/{id}/replies") })
        {
            using var response = await Send(method, Dev, path, portal, new { text = "x" });
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        }

        // A valid API key is not a staff user: 403.
        using var created = await Send(HttpMethod.Post, Dev, "ApiKeys/v1", _api.Token(userId: Manager, roles: "CRM.Admin"),
            new { name = "a4 key", scopes = new[] { "leads:create" } });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var key = (await Json(created)).RootElement.GetProperty("key").GetString()!;
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/{Dev}/CRM/Conversations/v1");
        request.Headers.Add("X-Api-Key", key);
        using var withKey = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Forbidden, withKey.StatusCode);
        // A staff token reaches it; reading the detail does not mark it read.
        Assert.Equal(1, (await Get(RepToken, $"Conversations/v1/{id}")).RootElement.GetProperty("conversation").GetProperty("unreadCount").GetInt32());
    }

    [Fact]
    public async Task Each_user_sees_unassigned_conversations_and_their_teams_and_filters_apply()
    {
        var sandbox = await Channel(ChannelType.Sandbox);
        var email = await Channel(ChannelType.Email);
        var c1 = await Conversation(sandbox, "alpha", owner: null, name: "Alpha Customer");
        var c2 = await Conversation(sandbox, "bravo", owner: Rep, status: ConversationStatus.Pending);
        var c3 = await Conversation(email, "charlie", owner: Manager, status: ConversationStatus.Closed, breached: true);
        var c4 = await Conversation(email, "delta", owner: _outsider);

        Assert.Equal(new[] { c1, c2 }.Order(), await Ids(RepToken));
        Assert.Equal(new[] { c1, c2, c3 }.Order(), await Ids(ManagerToken));
        Assert.Equal(new[] { c1, c4 }.Order(), await Ids(OutsiderToken));
        Assert.Equal(new[] { c1, c2, c3, c4 }.Order(), await Ids(AdminToken));

        using (var hidden = await Send(HttpMethod.Get, Dev, $"Conversations/v1/{c3}", RepToken))
        {
            Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode); // the manager's: not the rep's to see
        }

        Assert.Equal(new[] { c1, c4 }.Order(), await Ids(AdminToken, "status=Open"));
        Assert.Equal(new[] { c1, c2, c4 }.Order(), await Ids(AdminToken, "status=open,Pending"));
        Assert.Equal(new[] { c3, c4 }.Order(), await Ids(AdminToken, $"channelAccountId={email}"));
        Assert.Equal(new[] { c3, c4 }.Order(), await Ids(AdminToken, "channelType=Email"));
        Assert.Equal(new[] { c2 }, await Ids(AdminToken, $"ownerId={Rep}"));
        Assert.Equal(new[] { c1 }, await Ids(AdminToken, "unassigned=true"));
        Assert.Equal(new[] { c2, c3, c4 }.Order(), await Ids(AdminToken, "unassigned=false"));
        Assert.Equal(new[] { c3 }, await Ids(AdminToken, "slaBreached=true"));
        Assert.Equal(new[] { c1 }, await Ids(AdminToken, $"channelAccountId={sandbox}", search: "alpha%20custom")); // the display name, any case
        Assert.Equal(new[] { c2 }, await Ids(AdminToken, "", search: $"{_run}-bravo")); // the handle

        // Newest activity first, paged.
        using var paged = await Send(HttpMethod.Get, Dev, $"Conversations/v1?search={_run}&pageSize=3&pageIndex=1", AdminToken);
        var page = (await Json(paged)).RootElement;
        Assert.Equal(4, page.GetProperty("totalCount").GetInt32());
        Assert.Equal(3, page.GetProperty("items").GetArrayLength());
        var first = page.GetProperty("items")[0];
        Assert.Equal(c4, first.GetProperty("id").GetGuid()); // the newest last message
        Assert.Equal("Email", first.GetProperty("channelType").GetString());
        using var second = await Send(HttpMethod.Get, Dev, $"Conversations/v1?search={_run}&pageSize=3&pageIndex=2", AdminToken);
        Assert.Equal(1, (await Json(second)).RootElement.GetProperty("items").GetArrayLength());

        foreach (var bad in new[] { "status=Snoozed", "channelType=Fax", "pageSize=101", "pageIndex=0", $"ownerId={Rep}&unassigned=true" })
        {
            using var invalid = await Send(HttpMethod.Get, Dev, $"Conversations/v1?{bad}", AdminToken);
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        }
    }

    [Fact]
    public async Task Detail_has_the_messages_in_order_and_a_reply_is_queued()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var at = DateTime.UtcNow.AddMinutes(-10);
        var id = await Conversation(channel, "echo", owner: null, firstInboundAt: at, due: at.AddMinutes(30), unread: 2,
            messages: new[] { ("Second question", at.AddMinutes(1)), ("First question", at) });

        var detail = (await Get(RepToken, $"Conversations/v1/{id}")).RootElement;
        Assert.Equal(id, detail.GetProperty("conversation").GetProperty("id").GetGuid());
        Assert.Equal(new[] { "First question", "Second question" }, detail.GetProperty("messages").EnumerateArray().Select(m => m.GetProperty("body").GetString()));

        using var reply = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/replies", RepToken, new { text = "  Here is your quote.  " });
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
        var message = (await Json(reply)).RootElement;
        Assert.Equal("Outbound", message.GetProperty("direction").GetString());
        Assert.Equal("Sent", message.GetProperty("deliveryStatus").GetString()); // queued, then sent at once by the sandbox (A5)
        Assert.Equal("Here is your quote.", message.GetProperty("body").GetString());
        Assert.Equal(Rep, message.GetProperty("authorUserId").GetString());

        var conversation = await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id));
        Assert.NotNull(conversation.FirstResponseAt);
        Assert.False(conversation.IsSlaBreached); // in time
        Assert.Equal("Here is your quote.", conversation.LastMessagePreview);
        Assert.Equal(conversation.FirstResponseAt, conversation.LastMessageAt);
        Assert.Equal(0, conversation.UnreadCount);
        Assert.Null(conversation.OwnerId); // replying does not assign

        // A second reply leaves the first-response time as it was; the messages endpoint lists all three.
        using (await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/replies", RepToken, new { text = "Anything else?" })) { }
        Assert.Equal(conversation.FirstResponseAt, (await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id))).FirstResponseAt);
        var messages = (await Get(RepToken, $"Conversations/v1/{id}/messages")).RootElement;
        Assert.Equal(new[] { "Inbound", "Inbound", "Outbound", "Outbound" }, messages.EnumerateArray().Select(m => m.GetProperty("direction").GetString()));

        // The audit log has the first response, never a message body.
        var audit = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == nameof(Conversation) && a.EntityId == id.ToString()).Select(a => a.Changes ?? "").ToListAsync());
        Assert.Single(audit, changes => changes.Contains("FirstResponseAt"));
        Assert.All(audit, changes => Assert.DoesNotContain("quote", changes));
        Assert.Equal(0, await _api.WithDb(db => db.Set<AuditLog>().CountAsync(a => a.EntityName == nameof(ConversationMessage))));

        foreach (var text in new[] { "", "   ", new string('x', 10_001) })
        {
            using var invalid = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/replies", RepToken, new { text });
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        }
    }

    [Fact]
    public async Task A_late_first_reply_breaches_the_SLA_and_a_breach_is_kept()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var at = DateTime.UtcNow.AddMinutes(-40);
        var late = await Conversation(channel, "late", owner: null, firstInboundAt: at, due: at.AddMinutes(15));
        var flagged = await Conversation(channel, "flagged", owner: null, firstInboundAt: DateTime.UtcNow.AddMinutes(-2),
            due: DateTime.UtcNow.AddMinutes(13), breached: true);

        foreach (var id in new[] { late, flagged })
        {
            using var reply = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/replies", ManagerToken, new { text = "Sorry for the wait." });
            Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
            var stored = await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id));
            Assert.NotNull(stored.FirstResponseAt);
            Assert.True(stored.IsSlaBreached);
        }
    }

    [Fact]
    public async Task Assigning_follows_the_team_rule()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var open = await Conversation(channel, "claim", owner: null);
        var repOwned = await Conversation(channel, "reps", owner: Rep);
        var outsiders = await Conversation(channel, "outsiders", owner: _outsider);

        // The rep claims an unassigned one, but cannot hand one to their manager (not in the rep's team).
        Assert.Equal(Rep, (await Assign(open, Rep, RepToken)).RootElement.GetProperty("ownerId").GetString());
        using (var upward = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{repOwned}/assign", RepToken, new { ownerId = Manager }))
        {
            Assert.Equal(HttpStatusCode.Forbidden, upward.StatusCode);
            Assert.Equal("NotYourTeam", await Title(upward));
        }
        // The manager takes the rep's; the rep then no longer sees it.
        Assert.Equal(Manager, (await Assign(repOwned, Manager, ManagerToken)).RootElement.GetProperty("ownerId").GetString());
        using (var gone = await Send(HttpMethod.Get, Dev, $"Conversations/v1/{repOwned}", RepToken))
        {
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        }
        // Another team's conversation: not visible, so 404.
        using (var foreign = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{outsiders}/assign", ManagerToken, new { ownerId = Manager }))
        {
            Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
        }
        // An admin: any conversation, to a user of the workspace only.
        Assert.Equal(Rep, (await Assign(outsiders, Rep, AdminToken)).RootElement.GetProperty("ownerId").GetString());
        using (var stranger = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{outsiders}/assign", AdminToken, new { ownerId = Guid.NewGuid().ToString() }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, stranger.StatusCode);
        }
        using (var system = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{open}/assign", AdminToken, new { ownerId = "0" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, system.StatusCode);
        }
        // Unassigned again by the manager (the rep is in their team).
        Assert.Equal(JsonValueKind.Null, (await Assign(open, null, ManagerToken)).RootElement.GetProperty("ownerId").ValueKind);

        var changes = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == nameof(Conversation) && a.EntityId == open.ToString() && a.Action == "Update")
            .Select(a => a.Changes ?? "").ToListAsync());
        Assert.Equal(2, changes.Count);
        Assert.All(changes, c => Assert.Contains("OwnerId", c));
    }

    [Fact]
    public async Task Close_reopen_pending_and_mark_read()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var id = await Conversation(channel, "status", owner: Rep, unread: 3);

        Assert.Equal("Closed", (await Post(RepToken, $"Conversations/v1/{id}/close")).RootElement.GetProperty("status").GetString());
        using (var reply = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/replies", RepToken, new { text = "late" }))
        {
            Assert.Equal(HttpStatusCode.Conflict, reply.StatusCode);
            Assert.Equal("ConversationClosed", await Title(reply));
        }
        Assert.Equal("Closed", (await Post(RepToken, $"Conversations/v1/{id}/close")).RootElement.GetProperty("status").GetString()); // no change
        Assert.Equal("Open", (await Post(ManagerToken, $"Conversations/v1/{id}/reopen")).RootElement.GetProperty("status").GetString());
        Assert.Equal("Pending", (await Post(RepToken, $"Conversations/v1/{id}/pending")).RootElement.GetProperty("status").GetString());

        var auditBefore = await AuditCount(id);
        Assert.Equal(0, (await Post(RepToken, $"Conversations/v1/{id}/mark-read")).RootElement.GetProperty("unreadCount").GetInt32());
        Assert.Equal(0, (await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id))).UnreadCount);
        Assert.Equal(auditBefore, await AuditCount(id)); // reading is not audited

        // Closed, reopened, pending: three status updates.
        Assert.Equal(3, await _api.WithDb(db => db.Set<AuditLog>().CountAsync(a => a.EntityName == nameof(Conversation)
            && a.EntityId == id.ToString() && a.Action == "Update" && a.Changes!.Contains("Status"))));

        using var outsider = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/close", OutsiderToken);
        Assert.Equal(HttpStatusCode.NotFound, outsider.StatusCode);
    }

    [Fact]
    public async Task Records_the_caller_can_see_are_linked_and_unlinked()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var id = await Conversation(channel, "link", owner: null);
        var repLead = await NewLead(RepToken, "Rep");
        var outsiderLead = await NewLead(OutsiderToken, "Outsider");

        var linked = (await Put(RepToken, $"Conversations/v1/{id}/link", new { recordType = "lead", recordId = repLead })).RootElement;
        Assert.Equal(repLead, linked.GetProperty("leadId").GetGuid());

        foreach (var body in new object[]
                 {
                     new { recordType = "Lead", recordId = outsiderLead },          // not the rep's to see
                     new { recordType = "Lead", recordId = Guid.NewGuid() },        // no such lead
                     new { recordType = "Contact", recordId = repLead },            // not a contact
                     new { recordType = "Invoice", recordId = repLead },
                     new { recordType = "Lead", recordId = (Guid?)null },
                 })
        {
            using var refused = await Send(HttpMethod.Put, Dev, $"Conversations/v1/{id}/link", RepToken, body);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        Assert.Equal(repLead, (await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id))).LeadId);

        using var unlinked = await Send(HttpMethod.Delete, Dev, $"Conversations/v1/{id}/link/Lead", RepToken);
        Assert.Equal(HttpStatusCode.OK, unlinked.StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Json(unlinked)).RootElement.GetProperty("leadId").ValueKind);
        using var badType = await Send(HttpMethod.Delete, Dev, $"Conversations/v1/{id}/link/Invoice", RepToken);
        Assert.Equal(HttpStatusCode.BadRequest, badType.StatusCode);

        // A deleted lead is unlinked by the link cleanup.
        await Put(RepToken, $"Conversations/v1/{id}/link", new { recordType = "Lead", recordId = repLead });
        await _api.WithDb(async db => { db.Remove(await db.Set<Lead>().SingleAsync(l => l.Id == repLead)); return await db.SaveChangesAsync(); });
        Assert.Null((await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id))).LeadId);
    }

    [Fact]
    public async Task A_lead_is_created_from_the_conversation_and_linked()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var mail = $"{_run}-jane@example.com";
        var id = await Conversation(channel, "jane", owner: null, name: "Jane Q Doe", handle: mail);

        using var created = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-lead", RepToken, new { company = "Doe Trading" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var leadId = (await Json(created)).RootElement.GetProperty("leadId").GetGuid();
        _leads.Add(leadId);
        var lead = await _api.WithDb(db => db.Set<Lead>().AsNoTracking().SingleAsync(l => l.Id == leadId));
        Assert.Equal(("Jane Q", "Doe", "Doe Trading", mail), (lead.FirstName, lead.LastName, lead.Company, lead.Email));
        Assert.Equal(Rep, lead.OwnerId);
        Assert.Equal(leadId, (await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id))).LeadId);

        using (var again = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-lead", RepToken, new { }))
        {
            Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
            Assert.Equal("LeadAlreadyLinked", await Title(again));
        }

        // The same e-mail on another conversation: the existing lead is not duplicated, nothing is linked.
        var twin = await Conversation(channel, "twin", owner: null, handle: mail);
        using (var duplicate = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{twin}/create-lead", RepToken, new { }))
        {
            Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
            Assert.Equal("DuplicateLead", await Title(duplicate));
        }
        Assert.Null((await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == twin))).LeadId);

        // A phone handle and no name: the placeholders, and the phone.
        var phone = $"+1 555 {Random.Shared.Next(1000000, 9999999)}";
        var anonymous = await Conversation(channel, "anon", owner: null, handle: phone);
        using var fromPhone = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{anonymous}/create-lead", ManagerToken);
        Assert.Equal(HttpStatusCode.Created, fromPhone.StatusCode);
        var phoneLeadId = (await Json(fromPhone)).RootElement.GetProperty("leadId").GetGuid();
        _leads.Add(phoneLeadId);
        var phoneLead = await _api.WithDb(db => db.Set<Lead>().AsNoTracking().SingleAsync(l => l.Id == phoneLeadId));
        Assert.Equal(("Not provided", "Not provided", "Not provided", phone, (string?)null),
            (phoneLead.FirstName, phoneLead.LastName, phoneLead.Company, phoneLead.Phone, phoneLead.Email));
    }

    [Fact]
    public async Task A_case_and_an_order_are_linked_unlinked_and_cleared_when_deleted()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var id = await Conversation(channel, "order", owner: null);
        var account = await NewAccount(RepToken);
        var order = await NewOrder(RepToken, account);
        var kase = await NewCase();

        var linked = (await Put(RepToken, $"Conversations/v1/{id}/link", new { recordType = "Order", recordId = order })).RootElement;
        Assert.Equal(order, linked.GetProperty("orderId").GetGuid());
        linked = (await Put(ManagerToken, $"Conversations/v1/{id}/link", new { recordType = "case", recordId = kase })).RootElement;
        Assert.Equal((order, kase), (linked.GetProperty("orderId").GetGuid(), linked.GetProperty("caseId").GetGuid()));

        foreach (var body in new object[] { new { recordType = "Order", recordId = Guid.NewGuid() }, new { recordType = "Case", recordId = order } })
        {
            using var refused = await Send(HttpMethod.Put, Dev, $"Conversations/v1/{id}/link", RepToken, body);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        using (var unlinked = await Send(HttpMethod.Delete, Dev, $"Conversations/v1/{id}/link/Order", RepToken))
        {
            Assert.Equal(JsonValueKind.Null, (await Json(unlinked)).RootElement.GetProperty("orderId").ValueKind);
        }

        // Deleted records are unlinked in the same save (the conversation stays).
        await Put(RepToken, $"Conversations/v1/{id}/link", new { recordType = "Order", recordId = order });
        await _api.WithDb(async db =>
        {
            db.Remove(await db.Set<CRM.Models.Case>().SingleAsync(c => c.Id == kase));
            db.Remove(await db.Set<CRM.Models.Order>().SingleAsync(o => o.Id == order));
            return await db.SaveChangesAsync();
        });
        var after = await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id));
        Assert.Equal(((Guid?)null, (Guid?)null), (after.CaseId, after.OrderId));
    }

    [Fact]
    public async Task A_case_is_opened_from_the_conversation_with_its_message_channel_and_links()
    {
        var channel = await Channel(ChannelType.WhatsApp);
        var account = await NewAccount(RepToken);
        var id = await Conversation(channel, "complaint", owner: null, name: "Layla Mansour", messages: new[]
        {
            ("I ordered navy.", DateTime.UtcNow.AddMinutes(-5)),
            ("The dress came in black, I want an exchange.", DateTime.UtcNow.AddMinutes(-4)),
        });
        await Put(RepToken, $"Conversations/v1/{id}/link", new { recordType = "Account", recordId = account });

        using (var badPriority = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-case", RepToken, new { priority = "Urgent" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, badPriority.StatusCode);
        }
        using var created = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-case", RepToken, new { priority = "High" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var caseId = (await Json(created)).RootElement.GetProperty("caseId").GetGuid();
        _cases.Add(caseId);
        var kase = await _api.WithDb(db => db.Set<CRM.Models.Case>().AsNoTracking().SingleAsync(c => c.Id == caseId));
        Assert.Equal(("WhatsApp conversation with Layla Mansour", "Layla Mansour wrote:\nThe dress came in black, I want an exchange.", "High", "New", "WhatsApp"),
            (kase.Subject, kase.Description, kase.Priority, kase.Status, kase.Origin));
        Assert.Equal(((Guid?)account, Rep), (kase.AccountId, kase.OwnerId));
        Assert.NotNull(kase.SlaDueDate);

        using var again = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-case", RepToken, new { });
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        Assert.Equal("CaseAlreadyLinked", await Title(again));

        // The body's subject and description win; an e-mail thread's subject is the default.
        var other = await Conversation(channel, "subject", owner: null);
        await _api.WithDb(db => db.Set<Conversation>().Where(c => c.Id == other).ExecuteUpdateAsync(s => s.SetProperty(c => c.Subject, "Damaged parcel")));
        using var fromSubject = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{other}/create-case", RepToken, new { description = "Torn box" });
        var otherCase = (await Json(fromSubject)).RootElement.GetProperty("caseId").GetGuid();
        _cases.Add(otherCase);
        var second = await _api.WithDb(db => db.Set<CRM.Models.Case>().AsNoTracking().SingleAsync(c => c.Id == otherCase));
        Assert.Equal(("Damaged parcel", "Torn box", "Medium"), (second.Subject, second.Description, second.Priority));
    }

    [Fact]
    public async Task A_contact_is_created_under_the_account_and_linked_by_its_real_id()
    {
        var channel = await Channel(ChannelType.WhatsApp);
        var phone = $"9715{Random.Shared.Next(10000000, 99999999)}";
        var id = await Conversation(channel, "contact", owner: null, name: "Omar Al Haddad", handle: phone);

        using (var noAccount = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-contact", RepToken, new { }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, noAccount.StatusCode);
            Assert.True((await Json(noAccount)).RootElement.GetProperty("errors").TryGetProperty("accountId", out _));
        }
        var outsiderAccount = await NewAccount(OutsiderToken);
        using (var notVisible = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-contact", RepToken, new { accountId = outsiderAccount }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, notVisible.StatusCode);
        }

        var account = await NewAccount(RepToken);
        using var created = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-contact", RepToken, new { accountId = account });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var view = (await Json(created)).RootElement;
        var contactId = view.GetProperty("contactId").GetGuid();
        Assert.Equal(account, view.GetProperty("accountId").GetGuid()); // the account is linked too
        var contact = await _api.WithDb(db => db.Set<CRM.Models.Contact>().AsNoTracking().SingleAsync(c => c.Id == contactId));
        Assert.Equal(("Omar Al", "Haddad", phone, (Guid?)account, Rep), (contact.FirstName, contact.LastName, contact.Phone, contact.AccountId, contact.Owner));

        using var again = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/create-contact", RepToken, new { accountId = account });
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        Assert.Equal("ContactAlreadyLinked", await Title(again));
    }

    [Fact]
    public async Task Another_workspace_cannot_reach_a_conversation()
    {
        var channel = await Channel(ChannelType.Sandbox);
        var id = await Conversation(channel, "isolated", owner: null);
        var dev2Admin = _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

        var dev2List = await (await Send(HttpMethod.Get, Dev2, $"Conversations/v1?search={_run}", dev2Admin)).Content.ReadAsStringAsync();
        Assert.DoesNotContain(id.ToString(), dev2List);
        foreach (var (method, path) in new[]
                 {
                     (HttpMethod.Get, $"Conversations/v1/{id}"), (HttpMethod.Post, $"Conversations/v1/{id}/replies"),
                     (HttpMethod.Post, $"Conversations/v1/{id}/close"), (HttpMethod.Post, $"Conversations/v1/{id}/assign"),
                     (HttpMethod.Post, $"Conversations/v1/{id}/mark-read"), (HttpMethod.Post, $"Conversations/v1/{id}/create-lead"),
                 })
        {
            using var response = await Send(method, Dev2, path, dev2Admin, new { text = "hello", ownerId = (string?)null });
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        using var crossed = await Send(HttpMethod.Get, Dev2, "Conversations/v1", RepToken);
        Assert.Equal(HttpStatusCode.Forbidden, crossed.StatusCode); // a Dev token on a Dev2 URL
        Assert.Equal(ConversationStatus.Open, (await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id))).Status);
    }

    // ---- fixtures ----

    private Task<Guid> Channel(ChannelType type) => _api.WithDb(async db =>
    {
        var account = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = type, Name = ChannelPrefix + type, CreatedBy = "0" };
        db.Add(account);
        await db.SaveChangesAsync();
        return account.Id;
    });

    private static int _clock;

    /// <summary>A conversation whose handle starts with the run prefix (unless given); each newer than the last.</summary>
    private Task<Guid> Conversation(Guid channel, string tag, string? owner, ConversationStatus status = ConversationStatus.Open,
        bool breached = false, string? name = null, string? handle = null, DateTime? firstInboundAt = null, DateTime? due = null,
        int unread = 1, (string Body, DateTime At)[]? messages = null) => _api.WithDb(async db =>
    {
        var last = DateTime.UtcNow.AddSeconds(-600 + Interlocked.Increment(ref _clock));
        var conversation = new Conversation
        {
            Id = Guid.NewGuid(), ChannelAccountId = channel, ExternalThreadId = $"{_run}-{tag}", CustomerHandle = handle ?? $"{_run}-{tag}",
            CustomerDisplayName = name, Status = status, OwnerId = owner, IsSlaBreached = breached, UnreadCount = unread,
            LastMessageAt = last, LastMessagePreview = tag, FirstInboundAt = firstInboundAt ?? last,
            FirstResponseDueAt = due ?? (firstInboundAt ?? last).AddMinutes(15), CreatedBy = "0",
        };
        db.Add(conversation);
        foreach (var (body, at) in messages ?? Array.Empty<(string, DateTime)>())
        {
            db.Add(new ConversationMessage
            {
                Id = Guid.NewGuid(), ConversationId = conversation.Id, ChannelAccountId = channel, Direction = MessageDirection.Inbound,
                ExternalMessageId = Guid.NewGuid().ToString("N"), Body = body, SenderHandle = conversation.CustomerHandle,
                DeliveryStatus = MessageDeliveryStatus.Received, CreatedAt = at, CreatedBy = "0",
            });
        }
        await db.SaveChangesAsync();
        return conversation.Id;
    });

    private async Task<Guid> NewLead(string token, string who)
    {
        using var response = await Send(HttpMethod.Post, Dev, "Leads/v1", token,
            new { firstName = who, lastName = "Lead", company = "A4 Co", email = $"{_run}-{who.ToLowerInvariant()}-{Guid.NewGuid():N}@example.com" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var id = (await Json(response)).RootElement.GetProperty("id").GetGuid();
        _leads.Add(id);
        return id;
    }

    private async Task<Guid> NewAccount(string token)
    {
        using var response = await Send(HttpMethod.Post, Dev, "Accounts/v1", token, new { name = $"{_run} Account {Guid.NewGuid():N}"[..40] });
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var id = (await Json(response)).RootElement.GetProperty("id").GetGuid();
        _accounts.Add(id);
        return id;
    }

    private async Task<Guid> NewOrder(string token, Guid account)
    {
        using var response = await Send(HttpMethod.Post, Dev, "Orders/v1", token, new { orderNumber = $"{_run}-1", accountId = account, status = "Draft" });
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var id = (await Json(response)).RootElement.GetProperty("id").GetGuid();
        _orders.Add(id);
        return id;
    }

    private Task<Guid> NewCase() => _api.WithDb(async db =>
    {
        var kase = new CRM.Models.Case($"{_run} case", null, "Medium", "New", null, null, null, null) { Id = Guid.NewGuid() };
        db.Add(kase);
        await db.SaveChangesAsync();
        _cases.Add(kase.Id);
        return kase.Id;
    });

    // ---- helpers ----

    private async Task<Guid[]> Ids(string token, string filter = "", string? search = null)
    {
        using var response = await Send(HttpMethod.Get, Dev, $"Conversations/v1?pageSize=100&search={search ?? _run}&{filter}", token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await Json(response)).RootElement.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetGuid()).Order().ToArray();
    }

    private Task<int> AuditCount(Guid id) =>
        _api.WithDb(db => db.Set<AuditLog>().CountAsync(a => a.EntityName == nameof(Conversation) && a.EntityId == id.ToString()));

    private async Task<JsonDocument> Assign(Guid id, string? owner, string token)
    {
        using var response = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{id}/assign", token, new { ownerId = owner });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await Json(response);
    }

    private async Task<JsonDocument> Get(string token, string path)
    {
        using var response = await Send(HttpMethod.Get, Dev, path, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await Json(response);
    }

    private async Task<JsonDocument> Post(string token, string path)
    {
        using var response = await Send(HttpMethod.Post, Dev, path, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await Json(response);
    }

    private async Task<JsonDocument> Put(string token, string path, object body)
    {
        using var response = await Send(HttpMethod.Put, Dev, path, token, body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await Json(response);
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
