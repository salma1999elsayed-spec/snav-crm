using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Conversations;
using CRM.ExecutiveSummary;
using CRM.Tenants;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Lead = CRM.Models.Lead;
using Opportunity = CRM.Models.Opportunity;
using Stage = CRM.Models.OpportunityStage;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step B2: GET ExecutiveSummary/v1. Each test gets a workspace of its own (so the figures are exact, whatever else runs):
/// manager M with reps R1 and R2; department manager D whose department has R3; L, a rep with no team. Opportunities,
/// leads, conversations, messages, tasks and meetings with known amounts and times (relative to now, except the closed
/// deals' dates, which are in 2026 for the period filter). Everything of the workspace is removed afterwards.
/// </summary>
public sealed class ExecutiveSummaryTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _tenant = Guid.NewGuid().ToString();
    private readonly string _m = Guid.NewGuid().ToString(), _r1 = Guid.NewGuid().ToString(), _r2 = Guid.NewGuid().ToString();
    private readonly string _r3 = Guid.NewGuid().ToString(), _d = Guid.NewGuid().ToString(), _l = Guid.NewGuid().ToString();
    private readonly DateTime _now = DateTime.UtcNow;

    // The seeded records, by name.
    private Guid _o1, _o2, _o8, _o9, _c2, _c3, _c5, _c7, _waAccount, _emailAccount, _sandboxAccount;

    public ExecutiveSummaryTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string Token(string user, string? roles = null) => _api.Token(tenantId: _tenant, userId: user, roles: roles);
    private string ManagerToken => Token(_m);
    private string AdminToken => Token(Guid.NewGuid().ToString(), "CRM.Admin");

    public async System.Threading.Tasks.Task InitializeAsync()
    {
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            db.Set<TenantRecord>().Add(new TenantRecord
            {
                Id = Guid.Parse(_tenant), Name = "B2 exec", Slug = $"b2-{_tenant[..8]}", Status = TenantStatus.Active, CreatedAt = DateTime.UtcNow,
            });
            await db.SaveChangesAsync();
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            foreach (var (id, name) in new[] { (_m, "Mona Manager"), (_r1, "Rami One"), (_r2, "Rana Two"), (_r3, "Rio Three"), (_d, "Dina Dept"), (_l, "Lone Rep") })
            {
                var email = $"{id}@b2.example.com";
                var created = await users.CreateAsync(new AppUser
                {
                    Id = id, UserName = email, Email = email, EmailConfirmed = true, TenantId = _tenant, UserType = UserType.InternalStaff, DisplayName = name,
                });
                Assert.True(created.Succeeded, string.Join(", ", created.Errors.Select(e => e.Description)));
            }
            return 0;
        });

        await _api.WithDb(_tenant, async db =>
        {
            var department = new CRM.Department.Models.Department { Id = Guid.NewGuid(), Name = "B2 field", ManagerUserId = Guid.Parse(_d), CreatedBy = "0" };
            db.Add(department);
            foreach (var (user, manager, dept) in new (string, string?, Guid?)[] { (_m, null, null), (_r1, _m, null), (_r2, _m, null), (_r3, null, department.Id), (_d, null, null), (_l, null, null) })
            {
                db.Add(new CRM.UserManagement.Models.UserManagement { Id = Guid.NewGuid(), UserId = user, ManagerUserId = manager, DepartmentId = dept, CreatedBy = "0" });
            }

            var prospecting = new Stage("B2-1", "Prospecting", null) { Id = Guid.NewGuid(), CreatedBy = "0" };
            var negotiation = new Stage("B2-2", "Negotiation/Review", null) { Id = Guid.NewGuid(), CreatedBy = "0" };
            var won = new Stage("B2-3", "Closed Won", null) { Id = Guid.NewGuid(), CreatedBy = "0" };
            var lost = new Stage("B2-4", "Closed Lost", null) { Id = Guid.NewGuid(), CreatedBy = "0" };
            db.AddRange(prospecting, negotiation, won, lost);

            var future = new DateTime(2027, 6, 30, 0, 0, 0, DateTimeKind.Utc);
            Opportunity Deal(string owner, string channel, Stage stage, decimal amount, int? probability = null, DateTime? closed = null, DateTime? created = null)
            {
                var o = new Opportunity
                {
                    Id = Guid.NewGuid(), Name = $"B2 {channel} {amount}", OwnerId = owner, AssignTo = owner, SourceChannel = channel, OpportunityStageId = stage.Id,
                    Amount = amount, Probability = probability, ClosedDate = closed, ExpectedCloseDate = closed ?? future,
                    CreatedAt = created ?? _now, CreatedBy = owner,
                };
                db.Add(o);
                return o;
            }
            _o1 = Deal(_r1, "WhatsApp", prospecting, 10_000m, created: _now.AddDays(-30)).Id;        // weighted 2000; stalled
            _o2 = Deal(_r2, "WhatsApp", negotiation, 5_000m, probability: 50).Id;                   // weighted 2500
            Deal(_r1, "WhatsApp", won, 8_000m, closed: new DateTime(2026, 3, 10, 9, 0, 0, DateTimeKind.Utc));
            Deal(_r2, "WhatsApp", lost, 3_000m, closed: new DateTime(2026, 3, 20, 9, 0, 0, DateTimeKind.Utc));
            Deal(_r1, "Web", won, 2_000m, closed: new DateTime(2026, 4, 5, 9, 0, 0, DateTimeKind.Utc));
            Deal(_r1, "Web", won, 1_000m, closed: new DateTime(2026, 3, 31, 18, 0, 0, DateTimeKind.Utc));
            Deal(_r2, "Web", lost, 4_000m, closed: new DateTime(2026, 5, 1, 9, 0, 0, DateTimeKind.Utc));
            _o8 = Deal(_r3, "WhatsApp", prospecting, 123_456.78m, created: _now.AddDays(-1)).Id;     // R3's: not M's team
            _o9 = Deal(_r1, "Email", prospecting, 20_000m, created: _now.AddDays(-30)).Id;          // weighted 4000; touched 2 days ago
            db.Add(new CRM.Models.Task { Id = Guid.NewGuid(), OpportunityId = _o9, CreatedAt = _now.AddDays(-2), CreatedBy = _r1 });

            var wa = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = ChannelType.WhatsApp, Name = "B2 WhatsApp", Status = ChannelAccountStatus.Connected, CreatedBy = "0" };
            var mail = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = ChannelType.Email, Name = "B2 Mail", Status = ChannelAccountStatus.Error, LastError = "Token expired", CreatedBy = "0" };
            var sandbox = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = ChannelType.Sandbox, Name = "B2 Sandbox", Status = ChannelAccountStatus.Disconnected, CreatedBy = "0" };
            db.AddRange(wa, mail, sandbox);
            (_waAccount, _emailAccount, _sandboxAccount) = (wa.Id, mail.Id, sandbox.Id);

            Conversation Talk(ChannelAccount account, string? owner, int inboundAgo, int? answeredAfter, bool breached = false,
                ConversationStatus status = ConversationStatus.Open, Guid? opportunity = null, string? name = null)
            {
                var inbound = _now.AddMinutes(-inboundAgo);
                var c = new Conversation
                {
                    Id = Guid.NewGuid(), ChannelAccountId = account.Id, ExternalThreadId = Guid.NewGuid().ToString("N"), CustomerHandle = $"{Guid.NewGuid():N}@cust.example.com",
                    CustomerDisplayName = name, OwnerId = owner, Status = status, FirstInboundAt = inbound, FirstResponseDueAt = inbound.AddMinutes(15),
                    FirstResponseAt = answeredAfter is { } after ? inbound.AddMinutes(after) : null, IsSlaBreached = breached, OpportunityId = opportunity,
                    LastMessageAt = inbound, CreatedAt = inbound, CreatedBy = "0",
                };
                db.Add(c);
                return c;
            }
            var c1 = Talk(wa, _r1, 100, 5);                                                           // within (5 min)
            _c2 = Talk(wa, _r1, 200, 30, breached: true).Id;                                          // late (30), breached, open
            _c3 = Talk(mail, _r2, 60, null, breached: true, status: ConversationStatus.Pending).Id;   // unanswered, past due, breached
            Talk(wa, _r2, 10, null);                                                                  // not due yet: not eligible
            var c5 = Talk(mail, _r1, 300, 10, opportunity: _o9, name: "Big Buyer");                   // within (10); customer waiting again
            _c5 = c5.Id;
            Talk(wa, null, 40, null);                                                                 // unassigned, past due (not flagged yet)
            _c7 = Talk(wa, _r3, 90, null, breached: true).Id;                                         // R3's
            Talk(wa, _r1, 500, 21, breached: true, status: ConversationStatus.Closed);                // late (21), closed

            void Message(Guid conversation, Guid account, MessageDirection direction, int ago) => db.Add(new ConversationMessage
            {
                Id = Guid.NewGuid(), ConversationId = conversation, ChannelAccountId = account, Direction = direction, Body = "b2",
                ExternalMessageId = Guid.NewGuid().ToString("N"),
                DeliveryStatus = direction == MessageDirection.Inbound ? MessageDeliveryStatus.Received : MessageDeliveryStatus.Sent,
                CreatedAt = _now.AddMinutes(-ago), CreatedBy = "0",
            });
            Message(c5.Id, mail.Id, MessageDirection.Inbound, 300);
            Message(c5.Id, mail.Id, MessageDirection.Outbound, 290);
            Message(c5.Id, mail.Id, MessageDirection.Inbound, 30);

            Lead NewLead(string owner, string channel, int createdAgo)
            {
                var lead = new Lead("B2", channel, "B2 Co", null, null, null, null, null, null, null, null, null, null, $"{Guid.NewGuid():N}@lead.example.com",
                    null, null, null, null, null, null, null, null, false, null, null, null, null, null, owner)
                {
                    Id = Guid.NewGuid(), OwnerId = owner, SourceChannel = channel, CreatedAt = _now.AddMinutes(-createdAgo), CreatedBy = owner,
                };
                db.Add(lead);
                return lead;
            }
            var l1 = NewLead(_r1, "WhatsApp", 120);   // task after 10 min
            var l2 = NewLead(_r2, "Web", 60);         // meeting after 30 min
            var l3 = NewLead(_r1, "Email", 50);       // the conversation was answered before the lead existed: 0
            NewLead(_r2, "Manual", 20);               // not touched yet
            NewLead(_r3, "WhatsApp", 15);             // R3's
            c5.LeadId = l3.Id;
            db.Add(new CRM.Models.Task { Id = Guid.NewGuid(), LeadId = l1.Id, CreatedAt = _now.AddMinutes(-110), CreatedBy = _r1 });
            db.Add(new CRM.Models.Activity(null, "B2 meeting", null, null, null, null, null, null, null, null, "B2", null, null, null, null, null, null, null, null, null)
            {
                Id = Guid.NewGuid(), LeadId = l2.Id, CreatedAt = _now.AddMinutes(-30), CreatedBy = _r2,
            });
            _ = c1;
            return await db.SaveChangesAsync();
        });
    }

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            var tables = await db.Database.SqlQueryRaw<string>(
                "SELECT QUOTENAME(SCHEMA_NAME(t.schema_id)) + '.' + QUOTENAME(t.name) AS Value FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id " +
                "WHERE c.name = 'TenantId' AND SCHEMA_NAME(t.schema_id) IN ('CRM', 'auth')").ToListAsync();
            // Foreign keys between them: delete in passes until nothing is left.
            for (var pass = 0; pass < 6 && tables.Count > 0; pass++)
            {
                foreach (var table in tables.ToList())
                {
                    try
                    {
                        await db.Database.ExecuteSqlRawAsync($"DELETE FROM {table} WHERE TenantId = {{0}}", _tenant);
                        tables.Remove(table);
                    }
                    catch (Microsoft.Data.SqlClient.SqlException) { }
                }
            }
            await db.Database.ExecuteSqlRawAsync("DELETE FROM [platform].[Tenant] WHERE Id = {0}", Guid.Parse(_tenant));
            return 0;
        });
    }

    [Fact]
    public async System.Threading.Tasks.Task Only_managers_and_admins_get_it()
    {
        using (var rep = await Get(Token(_l)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, rep.StatusCode);
            Assert.Contains("NotAManager", await rep.Content.ReadAsStringAsync());
        }
        using (var reportOnly = await Get(Token(_r1))) Assert.Equal(HttpStatusCode.Forbidden, reportOnly.StatusCode); // a rep with a manager, no team
        using (var manager = await Get(ManagerToken)) Assert.Equal(HttpStatusCode.OK, manager.StatusCode);
        using (var departmentManager = await Get(Token(_d))) Assert.Equal(HttpStatusCode.OK, departmentManager.StatusCode);
        using (var admin = await Get(AdminToken)) Assert.Equal(HttpStatusCode.OK, admin.StatusCode);
        using (var portal = await Get(_api.Token(tenantId: _tenant, userType: "PortalCustomer", userId: _m))) Assert.Equal(HttpStatusCode.Forbidden, portal.StatusCode);
        using (var anonymous = await Get(null)) Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
    }

    [Fact]
    public async System.Threading.Tasks.Task The_manager_sees_the_team_s_pipeline_by_channel()
    {
        var summary = await Summary(ManagerToken);
        Assert.False(summary.GetProperty("scope").GetProperty("allRecords").GetBoolean());
        Assert.Equal(3, summary.GetProperty("scope").GetProperty("teamSize").GetInt32()); // M, R1, R2

        var pipeline = summary.GetProperty("pipeline");
        Assert.Equal(new[] { "Web", "Email", "WhatsApp" }, pipeline.GetProperty("byChannel").EnumerateArray().Select(c => c.GetProperty("channel").GetString()));
        AssertPipeline(Channel(pipeline, "WhatsApp"), open: 2, openAmount: 15_000m, weighted: 4_500m, won: 1, wonAmount: 8_000m, lost: 1, lostAmount: 3_000m, winRate: 50.0);
        AssertPipeline(Channel(pipeline, "Web"), open: 0, openAmount: 0m, weighted: 0m, won: 2, wonAmount: 3_000m, lost: 1, lostAmount: 4_000m, winRate: 66.7);
        AssertPipeline(Channel(pipeline, "Email"), open: 1, openAmount: 20_000m, weighted: 4_000m, won: 0, wonAmount: 0m, lost: 0, lostAmount: 0m, winRate: null);
        AssertPipeline(pipeline.GetProperty("totals"), open: 3, openAmount: 35_000m, weighted: 8_500m, won: 3, wonAmount: 11_000m, lost: 2, lostAmount: 7_000m, winRate: 60.0);
        Assert.DoesNotContain("123456.78", summary.GetRawText()); // R3's deal is not the manager's
    }

    [Fact]
    public async System.Threading.Tasks.Task SLA_and_speed_to_lead_are_medians_and_shares_of_the_team_s_conversations()
    {
        var sla = (await Summary(ManagerToken)).GetProperty("sla");
        Assert.Equal(7, sla.GetProperty("conversations").GetInt32());              // the team's 6 and the unassigned one; not R3's
        Assert.Equal(6, sla.GetProperty("eligibleConversations").GetInt32());      // all but the one not yet due
        Assert.Equal(2, sla.GetProperty("answeredWithinSla").GetInt32());          // 5 and 10 minutes
        Assert.Equal(33.3, sla.GetProperty("withinSlaPercent").GetDouble());
        Assert.Equal(4, sla.GetProperty("answeredConversations").GetInt32());
        Assert.Equal(15.5, sla.GetProperty("medianFirstResponseMinutes").GetDouble()); // 5, 10, 21, 30
        Assert.Equal(4, sla.GetProperty("leads").GetInt32());
        Assert.Equal(3, sla.GetProperty("leadsTouched").GetInt32());
        Assert.Equal(1, sla.GetProperty("leadsAwaitingFirstTouch").GetInt32());
        Assert.Equal(10.0, sla.GetProperty("medianSpeedToLeadMinutes").GetDouble()); // 0, 10, 30
    }

    [Fact]
    public async System.Threading.Tasks.Task The_risk_radar_lists_breaches_high_value_deals_at_risk_and_failing_channels()
    {
        var risk = (await Summary(ManagerToken)).GetProperty("risk");
        Assert.Equal(2, risk.GetProperty("breachedConversationCount").GetInt32());
        var breached = risk.GetProperty("breachedConversations").EnumerateArray().ToList();
        Assert.Equal(new[] { _c2, _c3 }, breached.Select(b => b.GetProperty("conversationId").GetGuid())); // the longest overdue first
        Assert.True(breached[0].GetProperty("answered").GetBoolean());
        Assert.Equal(15.0, breached[0].GetProperty("minutesOverdue").GetDouble());   // answered 15 minutes late
        Assert.False(breached[1].GetProperty("answered").GetBoolean());
        Assert.InRange(breached[1].GetProperty("minutesOverdue").GetDouble(), 44.5, 50); // due 45 minutes ago, still waiting
        Assert.Equal("Email", breached[1].GetProperty("channelType").GetString());
        Assert.Equal("Pending", breached[1].GetProperty("status").GetString());

        var highValue = risk.GetProperty("highValue").EnumerateArray().ToList();
        Assert.Equal(new[] { "AwaitingReply", "StalledOpportunity" }, highValue.Select(h => h.GetProperty("kind").GetString()));
        Assert.Equal(_o9, highValue[0].GetProperty("opportunityId").GetGuid());
        Assert.Equal(_c5, highValue[0].GetProperty("conversationId").GetGuid());
        Assert.Equal("Big Buyer", highValue[0].GetProperty("customer").GetString());
        Assert.Equal(20_000m, highValue[0].GetProperty("amount").GetDecimal());
        Assert.Equal(_o1, highValue[1].GetProperty("opportunityId").GetGuid());
        Assert.InRange(highValue[1].GetProperty("daysSinceActivity").GetDouble(), 29.9, 30.1);

        var alerts = risk.GetProperty("channelAccounts").EnumerateArray().ToList();
        Assert.Equal(new[] { _emailAccount, _sandboxAccount }, alerts.Select(a => a.GetProperty("id").GetGuid())); // Error first
        Assert.Equal(("Error", "Token expired"), (alerts[0].GetProperty("status").GetString(), alerts[0].GetProperty("lastError").GetString()));
        Assert.DoesNotContain(_waAccount.ToString(), risk.GetRawText());
        Assert.DoesNotContain(_c7.ToString(), risk.GetRawText()); // R3's breach
    }

    [Fact]
    public async System.Threading.Tasks.Task The_team_snapshot_counts_per_channel_and_per_rep()
    {
        var snapshot = (await Summary(ManagerToken)).GetProperty("snapshot");
        var byChannel = snapshot.GetProperty("byChannel").EnumerateArray()
            .ToDictionary(c => c.GetProperty("channel").GetString()!, c => (c.GetProperty("conversations").GetInt32(), c.GetProperty("leads").GetInt32()));
        Assert.Equal(new[] { "Manual", "Web", "Email", "WhatsApp" }, byChannel.Keys);
        Assert.Equal((0, 1), byChannel["Manual"]);
        Assert.Equal((0, 1), byChannel["Web"]);
        Assert.Equal((2, 1), byChannel["Email"]);
        Assert.Equal((5, 1), byChannel["WhatsApp"]);

        var reps = snapshot.GetProperty("reps").EnumerateArray().ToList();
        Assert.Equal(new[] { _r1, _r2, _m }, reps.Select(r => r.GetProperty("userId").GetString()));
        Assert.Equal("Rami One", reps[0].GetProperty("name").GetString());
        Assert.Equal((3, 1, 4, 16.5), (reps[0].GetProperty("openConversations").GetInt32(), reps[0].GetProperty("breachedOpenConversations").GetInt32(),
            reps[0].GetProperty("answeredConversations").GetInt32(), reps[0].GetProperty("averageFirstResponseMinutes").GetDouble())); // (5+30+10+21)/4
        Assert.Equal((2, 1, 0, JsonValueKind.Null), (reps[1].GetProperty("openConversations").GetInt32(), reps[1].GetProperty("breachedOpenConversations").GetInt32(),
            reps[1].GetProperty("answeredConversations").GetInt32(), reps[1].GetProperty("averageFirstResponseMinutes").ValueKind));
        Assert.Equal(0, reps[2].GetProperty("openConversations").GetInt32());
        Assert.Equal(1, snapshot.GetProperty("unassignedOpenConversations").GetInt32());
    }

    [Fact]
    public async System.Threading.Tasks.Task Filters_by_owner_channel_and_period()
    {
        // One rep of the team.
        var r2 = await Summary(ManagerToken, $"ownerId={_r2}");
        AssertPipeline(r2.GetProperty("pipeline").GetProperty("totals"), open: 1, openAmount: 5_000m, weighted: 2_500m, won: 0, wonAmount: 0m, lost: 2, lostAmount: 7_000m, winRate: 0.0);
        Assert.Equal(2, r2.GetProperty("sla").GetProperty("conversations").GetInt32());
        Assert.Equal(2, r2.GetProperty("sla").GetProperty("leads").GetInt32());
        Assert.Equal(new[] { _r2 }, r2.GetProperty("snapshot").GetProperty("reps").EnumerateArray().Select(r => r.GetProperty("userId").GetString()));
        Assert.Equal(0, r2.GetProperty("snapshot").GetProperty("unassignedOpenConversations").GetInt32());
        Assert.Equal(new[] { _c3 }, r2.GetProperty("risk").GetProperty("breachedConversations").EnumerateArray().Select(b => b.GetProperty("conversationId").GetGuid()));

        // Someone outside the team: refused for the manager; an admin may.
        using (var outsider = await Get(ManagerToken, $"ownerId={_r3}")) Assert.Equal(HttpStatusCode.Forbidden, outsider.StatusCode);
        var r3 = await Summary(AdminToken, $"ownerId={_r3}");
        Assert.Equal(123_456.78m, r3.GetProperty("pipeline").GetProperty("totals").GetProperty("openAmount").GetDecimal());

        // One channel (any spelling): its deals, leads, conversations and channel accounts only.
        var whatsapp = await Summary(ManagerToken, "channel=whatsapp");
        Assert.Equal("WhatsApp", whatsapp.GetProperty("filters").GetProperty("channel").GetString());
        Assert.Equal(new[] { "WhatsApp" }, whatsapp.GetProperty("pipeline").GetProperty("byChannel").EnumerateArray().Select(c => c.GetProperty("channel").GetString()));
        Assert.Equal(5, whatsapp.GetProperty("sla").GetProperty("conversations").GetInt32());
        Assert.Equal(1, whatsapp.GetProperty("sla").GetProperty("leads").GetInt32());
        Assert.Empty(whatsapp.GetProperty("risk").GetProperty("channelAccounts").EnumerateArray()); // the WhatsApp account is connected
        var web = await Summary(ManagerToken, "channel=Web");
        Assert.Equal(0, web.GetProperty("sla").GetProperty("conversations").GetInt32()); // no conversations come in on the web form
        Assert.Equal(1, web.GetProperty("sla").GetProperty("leads").GetInt32());

        // March 2026: the deals closed then (the 31st counts in full); nothing of today's.
        var march = await Summary(ManagerToken, "from=2026-03-01&to=2026-03-31");
        var pipeline = march.GetProperty("pipeline");
        AssertPipeline(pipeline.GetProperty("totals"), open: 0, openAmount: 0m, weighted: 0m, won: 2, wonAmount: 9_000m, lost: 1, lostAmount: 3_000m, winRate: 66.7);
        AssertPipeline(Channel(pipeline, "Web"), open: 0, openAmount: 0m, weighted: 0m, won: 1, wonAmount: 1_000m, lost: 0, lostAmount: 0m, winRate: 100.0);
        Assert.Equal(0, march.GetProperty("sla").GetProperty("conversations").GetInt32());
        Assert.Equal(JsonValueKind.Null, march.GetProperty("sla").GetProperty("medianFirstResponseMinutes").ValueKind);
        Assert.Equal(JsonValueKind.Null, march.GetProperty("sla").GetProperty("medianSpeedToLeadMinutes").ValueKind);
        Assert.Equal(3, march.GetProperty("snapshot").GetProperty("reps")[0].GetProperty("openConversations").GetInt32()); // open now, whatever the period
        Assert.Equal(2, march.GetProperty("risk").GetProperty("breachedConversationCount").GetInt32()); // the radar is about now

        // Combined: R1's WhatsApp deals in March.
        var combined = await Summary(ManagerToken, $"from=2026-03-01&to=2026-03-31&ownerId={_r1}&channel=WhatsApp");
        AssertPipeline(combined.GetProperty("pipeline").GetProperty("totals"), open: 0, openAmount: 0m, weighted: 0m, won: 1, wonAmount: 8_000m, lost: 0, lostAmount: 0m, winRate: 100.0);

        foreach (var bad in new[] { "from=2026-04-01&to=2026-03-01", "channel=Fax", "highValueThreshold=-1", "ownerId=0" })
        {
            using var response = await Get(ManagerToken, bad);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
    }

    [Fact]
    public async System.Threading.Tasks.Task The_high_value_threshold_comes_from_the_query_the_workspace_or_the_default()
    {
        var defaults = (await Summary(ManagerToken)).GetProperty("filters");
        Assert.Equal((10_000m, "default"), (defaults.GetProperty("highValueThreshold").GetDecimal(), defaults.GetProperty("thresholdSource").GetString()));

        await _api.WithDb(_tenant, db =>
        {
            db.Add(new CRM.ModuleParameters.Models.ModuleParameter { Id = Guid.NewGuid(), Name = ExecutiveSummaryEndpoint.ThresholdParameter, Value = "15000", CreatedBy = "0" });
            return db.SaveChangesAsync();
        });
        var workspace = await Summary(ManagerToken);
        Assert.Equal((15_000m, "workspace"), (workspace.GetProperty("filters").GetProperty("highValueThreshold").GetDecimal(),
            workspace.GetProperty("filters").GetProperty("thresholdSource").GetString()));
        Assert.Equal(new[] { _o9 }, workspace.GetProperty("risk").GetProperty("highValue").EnumerateArray().Select(h => h.GetProperty("opportunityId").GetGuid()));

        var query = await Summary(ManagerToken, "highValueThreshold=25000");
        Assert.Equal("query", query.GetProperty("filters").GetProperty("thresholdSource").GetString());
        Assert.Empty(query.GetProperty("risk").GetProperty("highValue").EnumerateArray());
    }

    [Fact]
    public async System.Threading.Tasks.Task Admins_see_the_whole_workspace_and_a_department_manager_their_department()
    {
        var admin = await Summary(AdminToken);
        Assert.True(admin.GetProperty("scope").GetProperty("allRecords").GetBoolean());
        Assert.Equal(6, admin.GetProperty("scope").GetProperty("teamSize").GetInt32()); // the workspace's staff
        Assert.Equal(3, admin.GetProperty("risk").GetProperty("breachedConversationCount").GetInt32());
        Assert.Equal(158_456.78m, admin.GetProperty("pipeline").GetProperty("totals").GetProperty("openAmount").GetDecimal());

        var department = await Summary(Token(_d));
        Assert.Equal(2, department.GetProperty("scope").GetProperty("teamSize").GetInt32()); // D and R3
        Assert.Equal(123_456.78m, department.GetProperty("pipeline").GetProperty("totals").GetProperty("openAmount").GetDecimal());
        Assert.Equal(new[] { _c7 }, department.GetProperty("risk").GetProperty("breachedConversations").EnumerateArray().Select(b => b.GetProperty("conversationId").GetGuid()));
    }

    [Fact]
    public async System.Threading.Tasks.Task Another_workspace_sees_none_of_it()
    {
        // This workspace's token on another workspace's URL.
        using (var crossed = await Get(ManagerToken, tenant: CrmApiFactory.DevTenant)) Assert.Equal(HttpStatusCode.Forbidden, crossed.StatusCode);

        // The dev workspace's admin: none of this workspace's records.
        var devAdmin = _api.Token(userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        using var response = await Get(devAdmin, tenant: CrmApiFactory.DevTenant);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        foreach (var id in new[] { _o1, _o8, _o9, _c2, _c3, _c5, _c7, _emailAccount, _sandboxAccount })
        {
            Assert.DoesNotContain(id.ToString(), body);
        }
        Assert.DoesNotContain("Rami One", body);
    }

    // ---- B4: the short-lived cache ----

    [Fact]
    public async System.Threading.Tasks.Task A_summary_is_cached_per_caller_and_filters_and_refresh_recomputes_it()
    {
        var (first, firstStatus) = await SummaryWithCache(ManagerToken);
        var (again, againStatus) = await SummaryWithCache(ManagerToken);
        Assert.Equal(("MISS", "HIT"), (firstStatus, againStatus));
        Assert.Equal(first.GetProperty("generatedAt").GetString(), again.GetProperty("generatedAt").GetString());

        // Another caller never gets the manager's figures: the department manager, an admin, another admin.
        var (department, departmentStatus) = await SummaryWithCache(Token(_d));
        Assert.Equal("MISS", departmentStatus);
        Assert.Equal(123_456.78m, department.GetProperty("pipeline").GetProperty("totals").GetProperty("openAmount").GetDecimal());
        Assert.Equal("MISS", (await SummaryWithCache(AdminToken)).Status);
        Assert.Equal("MISS", (await SummaryWithCache(AdminToken)).Status); // a different admin (user id)
        Assert.Equal(35_000m, (await SummaryWithCache(ManagerToken)).Summary.GetProperty("pipeline").GetProperty("totals").GetProperty("openAmount").GetDecimal());

        // Other filters are other entries; the same filters in another spelling are the same one.
        Assert.Equal("MISS", (await SummaryWithCache(ManagerToken, "channel=whatsapp")).Status);
        Assert.Equal("HIT", (await SummaryWithCache(ManagerToken, "channel=WhatsApp")).Status);
        Assert.Equal("MISS", (await SummaryWithCache(ManagerToken, $"ownerId={_r1}")).Status);
        Assert.Equal("MISS", (await SummaryWithCache(ManagerToken, "from=2026-03-01")).Status);
        Assert.Equal("HIT", (await SummaryWithCache(ManagerToken, "from=2026-03-01T00:00:00")).Status);

        // Access and the filters are checked before the cache.
        using (var rep = await Get(Token(_l))) { Assert.Equal(HttpStatusCode.Forbidden, rep.StatusCode); Assert.False(rep.Headers.Contains(ExecutiveSummaryEndpoint.CacheHeader)); }
        using (var outsider = await Get(ManagerToken, $"ownerId={_r3}")) Assert.Equal(HttpStatusCode.Forbidden, outsider.StatusCode);

        // refresh=true recomputes (and stores it for the next view).
        await System.Threading.Tasks.Task.Delay(20);
        var (refreshed, refreshStatus) = await SummaryWithCache(ManagerToken, "refresh=true");
        Assert.Equal("BYPASS", refreshStatus);
        Assert.True(refreshed.GetProperty("generatedAt").GetDateTime() > first.GetProperty("generatedAt").GetDateTime());
        var (afterRefresh, afterStatus) = await SummaryWithCache(ManagerToken);
        Assert.Equal("HIT", afterStatus);
        Assert.Equal(refreshed.GetProperty("generatedAt").GetString(), afterRefresh.GetProperty("generatedAt").GetString());
    }

    [Fact]
    public async System.Threading.Tasks.Task A_change_to_what_the_summary_reads_makes_it_fresh_and_nothing_else_does()
    {
        Assert.Equal("MISS", (await SummaryWithCache(ManagerToken)).Status);
        Assert.Equal("HIT", (await SummaryWithCache(ManagerToken)).Status);

        // Closing a conversation through the API: recomputed; the closed one leaves the breached list.
        using (var close = await Send(HttpMethod.Post, $"Conversations/v1/{_c3}/close", ManagerToken)) Assert.Equal(HttpStatusCode.OK, close.StatusCode);
        var (afterClose, closeStatus) = await SummaryWithCache(ManagerToken);
        Assert.Equal("MISS", closeStatus);
        Assert.Equal(1, afterClose.GetProperty("risk").GetProperty("breachedConversationCount").GetInt32());

        // A deal saved directly (a job, another endpoint): recomputed, with it.
        await _api.WithDb(_tenant, async db =>
        {
            var stage = await db.Set<Stage>().Where(s => s.Description == "Prospecting").Select(s => s.Id).SingleAsync();
            db.Add(new Opportunity { Id = Guid.NewGuid(), Name = "B4 new", OwnerId = _r1, SourceChannel = "WhatsApp", OpportunityStageId = stage, Amount = 1_000m, CreatedBy = _r1 });
            return await db.SaveChangesAsync();
        });
        var (afterDeal, dealStatus) = await SummaryWithCache(ManagerToken);
        Assert.Equal("MISS", dealStatus);
        Assert.Equal(36_000m, afterDeal.GetProperty("pipeline").GetProperty("totals").GetProperty("openAmount").GetDecimal());

        // A save of something the summary does not read, and another workspace's changes: still the cached one.
        await _api.WithDb(_tenant, db =>
        {
            db.Add(new CRM.Models.Notification(_m, "B4 note", "Not a figure", "Lead", Guid.NewGuid()));
            return db.SaveChangesAsync();
        });
        Assert.Equal("HIT", (await SummaryWithCache(ManagerToken)).Status);
        var probe = Guid.NewGuid();
        await _api.WithDb(CrmApiFactory.DevTenant, db =>
        {
            db.Add(new CRM.ModuleParameters.Models.ModuleParameter { Id = probe, Name = "B4 probe", Value = "1", CreatedBy = "0" });
            return db.SaveChangesAsync();
        });
        await _api.WithDb(CrmApiFactory.DevTenant, db => db.Set<CRM.ModuleParameters.Models.ModuleParameter>().Where(p => p.Id == probe).ExecuteDeleteAsync());
        Assert.Equal("HIT", (await SummaryWithCache(ManagerToken)).Status);
    }

    [Fact]
    public void Cache_entries_expire_and_are_keyed_by_tenant_generation_caller_and_filters()
    {
        var clock = new TestClock();
#pragma warning disable CS0618 // MemoryCacheOptions.Clock: the clock the cache expires entries by
        using var memory = new Microsoft.Extensions.Caching.Memory.MemoryCache(new Microsoft.Extensions.Caching.Memory.MemoryCacheOptions { Clock = clock });
#pragma warning restore CS0618
        var cache = new ExecutiveSummaryCache(memory);
        string Key(string tenant = "t1", string user = "u1", bool all = false, string? channel = null) =>
            cache.Key(tenant, user, all, null, null, null, channel, null);

        var key = Key();
        var view = new ExecutiveSummaryView(DateTime.UtcNow, new ExecutiveSummaryFilters(null, null, null, null, 10_000m, "default"),
            new ExecutiveScope(false, 1), null!, null!, null!, null!);
        cache.Set(key, view);
        Assert.True(cache.TryGet(key, out var found));
        Assert.Same(view, found);
        clock.UtcNow += ExecutiveSummaryCache.Ttl - TimeSpan.FromSeconds(1);
        Assert.True(cache.TryGet(key, out _));
        clock.UtcNow += TimeSpan.FromSeconds(2);
        Assert.False(cache.TryGet(key, out _)); // expired

        Assert.Equal(Key(), Key(user: "U1")); // ids compare without case
        Assert.NotEqual(Key(), Key(user: "u2"));
        Assert.NotEqual(Key(), Key(all: true));
        Assert.NotEqual(Key(), Key(channel: "Web"));
        Assert.NotEqual(Key(), Key(tenant: "t2"));
        var before = Key();
        cache.Invalidate("t1");
        Assert.NotEqual(before, Key());
        Assert.Equal(1, cache.Generation("t1"));
        Assert.Equal(0, cache.Generation("t2")); // only that tenant
    }

    private sealed class TestClock : Microsoft.Extensions.Internal.ISystemClock
    {
        public DateTimeOffset UtcNow { get; set; } = DateTimeOffset.UtcNow;
    }

    [Theory]
    [InlineData(new double[0], null)]
    [InlineData(new[] { 7.0 }, 7.0)]
    [InlineData(new[] { 30.0, 5.0, 10.0 }, 10.0)]
    [InlineData(new[] { 5.0, 10.0, 21.0, 30.0 }, 15.5)]
    [InlineData(new[] { 1.0, 2.0 }, 1.5)]
    public void Median_is_the_middle_value(double[] values, double? expected) => Assert.Equal(expected, ExecutiveMath.Median(values));

    [Fact]
    public void Probability_is_the_deal_s_own_else_its_stage_s()
    {
        Assert.Equal(50, ExecutiveMath.Probability(50, "Prospecting"));
        Assert.Equal(20, ExecutiveMath.Probability(null, "Prospecting"));
        Assert.Equal(80, ExecutiveMath.Probability(null, "Negotiation/Review"));
        Assert.Equal(100, ExecutiveMath.Probability(140, null));
        Assert.Null(ExecutiveMath.Percent(0, 0));
        Assert.Equal(66.7, ExecutiveMath.Percent(2, 3));
    }

    // ---- helpers ----

    private static JsonElement Channel(JsonElement pipeline, string channel) =>
        pipeline.GetProperty("byChannel").EnumerateArray().Single(c => c.GetProperty("channel").GetString() == channel);

    private static void AssertPipeline(JsonElement row, int open, decimal openAmount, decimal weighted, int won, decimal wonAmount, int lost, decimal lostAmount, double? winRate)
    {
        Assert.Equal((open, openAmount, weighted), (row.GetProperty("openCount").GetInt32(), row.GetProperty("openAmount").GetDecimal(), row.GetProperty("weightedAmount").GetDecimal()));
        Assert.Equal((won, wonAmount, lost, lostAmount), (row.GetProperty("wonCount").GetInt32(), row.GetProperty("wonAmount").GetDecimal(),
            row.GetProperty("lostCount").GetInt32(), row.GetProperty("lostAmount").GetDecimal()));
        var rate = row.GetProperty("winRate");
        Assert.Equal(winRate, rate.ValueKind == JsonValueKind.Null ? null : rate.GetDouble());
    }

    private async Task<JsonElement> Summary(string token, string query = "")
    {
        using var response = await Get(token, query);
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"{(int)response.StatusCode}: {body}");
        return JsonDocument.Parse(body).RootElement.Clone();
    }

    private async Task<(JsonElement Summary, string? Status)> SummaryWithCache(string token, string query = "")
    {
        using var response = await Get(token, query);
        var body = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"{(int)response.StatusCode}: {body}");
        var status = response.Headers.TryGetValues(ExecutiveSummaryEndpoint.CacheHeader, out var values) ? values.Single() : null;
        return (JsonDocument.Parse(body).RootElement.Clone(), status);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, string token)
    {
        using var request = new HttpRequestMessage(method, $"/api/{_tenant}/CRM/{path}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Get(string? token, string query = "", string? tenant = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/{tenant ?? _tenant}/CRM/ExecutiveSummary/v1{(query.Length > 0 ? "?" + query : "")}");
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }
}
