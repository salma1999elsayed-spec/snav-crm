using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Conversations;
using CRM.Tenants;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Opportunity = CRM.Models.Opportunity;
using Stage = CRM.Models.OpportunityStage;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step AI3: POST ExecutiveSummary/v1/ai/brief through a (fake) OpenAI-compatible provider. A workspace of its own:
/// manager M with rep R1, and L with no team; a stalled high-value deal, a breached conversation whose customer awaits
/// a reply, a failing channel account and a lead, each with a name that must never reach the model. Access and filters
/// as for the summary, the aggregated prompt, provider failures, rate limiting and privacy (audit log, application log).
/// </summary>
public sealed class ExecutiveBriefTests : IClassFixture<AiApiFactory>, IAsyncLifetime
{
    private static readonly string[] Private =
    {
        "ZEBRA Holdings", "Quincy Privateperson", "+15550009999", "Acme Secret Line", "SECRET-ERR-77", "Lena Leadname", "lena.lead@private.test",
        "Rami Secretrep", "Mona Bossname",
    };

    private readonly AiApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _tenant = Guid.NewGuid().ToString();
    private readonly string _m = Guid.NewGuid().ToString(), _r1 = Guid.NewGuid().ToString(), _l = Guid.NewGuid().ToString();
    private readonly DateTime _now = DateTime.UtcNow;
    private static readonly object Brief = new { headline = "Pipeline healthy, but WhatsApp replies are late.", priorities = new[] { "- Answer the 1 overdue WhatsApp conversation.", "Revive the stalled 50,000 deal.", "Fix the WhatsApp channel account." }, riskWatch = "A 50,000 deal has had no activity for 30 days." };

    public ExecutiveBriefTests(AiApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public async Task InitializeAsync()
    {
        _api.Ai.Reset();
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            db.Set<TenantRecord>().Add(new TenantRecord
            {
                Id = Guid.Parse(_tenant), Name = "AI3 exec", Slug = $"ai3-{_tenant[..8]}", Status = TenantStatus.Active, CreatedAt = DateTime.UtcNow,
            });
            await db.SaveChangesAsync();
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            foreach (var (id, name) in new[] { (_m, "Mona Bossname"), (_r1, "Rami Secretrep"), (_l, "Lone Rep") })
            {
                var email = $"{id}@ai3.example.com";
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
            foreach (var (user, manager) in new (string, string?)[] { (_m, null), (_r1, _m), (_l, null) })
            {
                db.Add(new CRM.UserManagement.Models.UserManagement { Id = Guid.NewGuid(), UserId = user, ManagerUserId = manager, CreatedBy = "0" });
            }
            var prospecting = new Stage("AI3-1", "Prospecting", null) { Id = Guid.NewGuid(), CreatedBy = "0" };
            db.Add(prospecting);
            var deal = new Opportunity
            {
                Id = Guid.NewGuid(), Name = "ZEBRA Holdings renewal", OwnerId = _r1, AssignTo = _r1, SourceChannel = "WhatsApp", OpportunityStageId = prospecting.Id,
                Amount = 50_000m, ExpectedCloseDate = _now.AddDays(60), CreatedAt = _now.AddDays(-30), CreatedBy = _r1,
            };
            db.Add(deal);
            // Stalled: nothing logged on it for 40 days (the other deal's conversation counts as its activity).
            db.Add(new Opportunity
            {
                Id = Guid.NewGuid(), Name = "ZEBRA Holdings expansion", OwnerId = _r1, AssignTo = _r1, SourceChannel = "WhatsApp", OpportunityStageId = prospecting.Id,
                Amount = 30_000m, ExpectedCloseDate = _now.AddDays(90), CreatedAt = _now.AddDays(-40), CreatedBy = _r1,
            });
            var account = new ChannelAccount
            {
                Id = Guid.NewGuid(), ChannelType = ChannelType.WhatsApp, Name = "Acme Secret Line", Status = ChannelAccountStatus.Error,
                LastError = "Graph said SECRET-ERR-77", CreatedBy = "0",
            };
            db.Add(account);
            var inbound = _now.AddHours(-3);
            var conversation = new Conversation
            {
                Id = Guid.NewGuid(), ChannelAccountId = account.Id, ExternalThreadId = Guid.NewGuid().ToString("N"), CustomerHandle = "+15550009999",
                CustomerDisplayName = "Quincy Privateperson", OwnerId = _r1, Status = ConversationStatus.Open, FirstInboundAt = inbound,
                FirstResponseDueAt = inbound.AddMinutes(15), IsSlaBreached = true, OpportunityId = deal.Id, LastMessageAt = inbound, CreatedAt = inbound, CreatedBy = "0",
            };
            db.Add(conversation);
            db.Add(new ConversationMessage
            {
                Id = Guid.NewGuid(), ConversationId = conversation.Id, ChannelAccountId = account.Id, Direction = MessageDirection.Inbound,
                Body = "Where is my ZEBRA order?", ExternalMessageId = Guid.NewGuid().ToString("N"), DeliveryStatus = MessageDeliveryStatus.Received,
                CreatedAt = inbound, CreatedBy = "0",
            });
            db.Add(new CRM.Models.Lead("Lena", "Leadname", "Lena Co", null, null, null, null, null, null, null, null, null, null, "lena.lead@private.test",
                null, null, null, null, null, null, null, null, false, null, null, null, null, null, _r1)
            {
                Id = Guid.NewGuid(), OwnerId = _r1, SourceChannel = "WhatsApp", CreatedAt = _now.AddHours(-1), CreatedBy = _r1,
            });
            return await db.SaveChangesAsync();
        });
    }

    public async Task DisposeAsync()
    {
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            var tables = await db.Database.SqlQueryRaw<string>(
                "SELECT QUOTENAME(SCHEMA_NAME(t.schema_id)) + '.' + QUOTENAME(t.name) AS Value FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id " +
                "WHERE c.name = 'TenantId' AND SCHEMA_NAME(t.schema_id) IN ('CRM', 'auth')").ToListAsync();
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
    public async Task A_manager_gets_a_brief_written_from_aggregated_figures_without_any_name()
    {
        _api.Ai.Respond = _ => ConversationAiTests.Completion(Brief);
        using var response = await Post(Token(_m), new { });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await Json(response);
        Assert.Equal("Pipeline healthy, but WhatsApp replies are late.", body.GetProperty("headline").GetString());
        Assert.Equal(new[] { "Answer the 1 overdue WhatsApp conversation.", "Revive the stalled 50,000 deal.", "Fix the WhatsApp channel account." },
            body.GetProperty("priorities").EnumerateArray().Select(p => p.GetString()));
        Assert.Equal("A 50,000 deal has had no activity for 30 days.", body.GetProperty("riskWatch").GetString());

        var call = Assert.Single(_api.Ai.Calls);
        Assert.Equal("https://ai.test/v1/chat/completions", call.Url);
        var (system, user) = Prompts(call);
        Assert.Contains("Use only the numbers given", system);
        Assert.Contains("\"riskWatch\"", system);
        Assert.StartsWith("<<<METRICS", user);
        Assert.EndsWith("METRICS>>>", user);
        Assert.Contains("Scope: a team of 2 people", user);
        Assert.Contains("Period: all time; channel filter: all channels; high-value threshold: 10,000", user);
        foreach (var expected in new[]
                 {
                     "- WhatsApp: open 2 (80,000",
                     "Risk now: 1 conversations past their first-response SLA; of the 1 most overdue: WhatsApp 1, 1 still unanswered",
                     "1 stalled (no activity in 14+ days) worth 30,000, by channel WhatsApp 1, longest 40 days without activity",
                     "1 with a customer awaiting a reply worth 50,000",
                     "Channel accounts needing attention: WhatsApp Error 1",
                     "Speed to lead (leads of the period): 1 leads",
                 })
        {
            Assert.True(user.Contains(expected, StringComparison.Ordinal), $"Missing \"{expected}\" in:\n{user}");
        }
        foreach (var secret in Private.Append(_r1).Append(_m).Append("Where is my"))
        {
            Assert.DoesNotContain(secret, user, StringComparison.OrdinalIgnoreCase);
        }
        Assert.DoesNotContain("@", user);
    }

    [Fact]
    public async Task The_command_center_filters_and_access_rules_apply_before_anything_is_sent()
    {
        _api.Ai.Respond = _ => ConversationAiTests.Completion(Brief);
        using (var filtered = await Post(Token(_m), new { from = "2026-01-01", to = "2026-12-31", channel = "email", highValueThreshold = 25000 }))
        {
            Assert.Equal(HttpStatusCode.OK, filtered.StatusCode);
        }
        Assert.Contains("Period: 2026-01-01 to 2026-12-31; channel filter: Email; high-value threshold: 25,000", Prompts(_api.Ai.Calls[^1]).User);
        using (var admin = await Post(Token(Guid.NewGuid().ToString(), "CRM.Admin"), new { }))
        {
            Assert.Equal(HttpStatusCode.OK, admin.StatusCode);
        }
        Assert.Contains("Scope: the whole workspace", Prompts(_api.Ai.Calls[^1]).User);
        using (var oneRep = await Post(Token(_m), new { ownerId = _r1 }))
        {
            Assert.Equal(HttpStatusCode.OK, oneRep.StatusCode);
        }
        Assert.Contains("filtered to one team member", Prompts(_api.Ai.Calls[^1]).User);
        var calls = _api.Ai.Calls.Count;

        foreach (var (token, body, status, title) in new (string, object, HttpStatusCode, string)[]
                 {
                     (Token(_l), new { }, HttpStatusCode.Forbidden, "NotAManager"),            // no team
                     (Token(_r1), new { }, HttpStatusCode.Forbidden, "NotAManager"),           // a rep with a manager
                     (Token(_m), new { ownerId = _l }, HttpStatusCode.Forbidden, "NotYourTeam"),
                     (Token(_m), new { from = "2026-05-01", to = "2026-04-01" }, HttpStatusCode.BadRequest, ""),
                     (Token(_m), new { channel = "Fax" }, HttpStatusCode.BadRequest, ""),
                 })
        {
            using var refused = await Post(token, body);
            Assert.Equal(status, refused.StatusCode);
            if (title.Length > 0) Assert.Contains(title, await refused.Content.ReadAsStringAsync());
        }
        using (var portal = await Post(_api.Token(tenantId: _tenant, userType: "PortalCustomer", userId: _m), new { }))
        {
            Assert.Equal(HttpStatusCode.Forbidden, portal.StatusCode);
        }
        using (var anonymous = await _client.PostAsync($"/api/{_tenant}/CRM/ExecutiveSummary/v1/ai/brief", JsonContent.Create(new { })))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        // Another workspace's token on this workspace's URL.
        using (var otherTenant = await Post(_api.Token(userId: _m), new { }))
        {
            Assert.Equal(HttpStatusCode.Forbidden, otherTenant.StatusCode);
        }
        Assert.Equal(calls, _api.Ai.Calls.Count); // none of them reached the provider
    }

    [Fact]
    public async Task Provider_failures_are_clean_problems_and_nothing_private_reaches_the_logs_or_the_audit_log()
    {
        var auditBefore = await _api.WithDb(_tenant, db => db.Set<CRM.Audit.AuditLog>().CountAsync());
        var logsBefore = _api.Logs.Events.Count;
        foreach (var (respond, status, title) in new (Func<HttpRequestMessage, HttpResponseMessage>, HttpStatusCode, string)[]
                 {
                     (_ => throw new TaskCanceledException("slow"), HttpStatusCode.GatewayTimeout, "AiTimeout"),
                     (_ => FakeGraphApi.Json(HttpStatusCode.Unauthorized, $$$"""{"error":{"message":"bad key {{{AiApiFactory.ApiKey}}}"}}"""), HttpStatusCode.BadGateway, "AiUpstreamError"),
                     (_ => ConversationAiTests.Completion(new { headline = "Only a headline" }), HttpStatusCode.BadGateway, "AiInvalidResponse"),
                     (_ => FakeGraphApi.Json(HttpStatusCode.OK, """{"choices":[{"message":{"content":"Here you go: things look fine."}}]}"""), HttpStatusCode.BadGateway, "AiInvalidResponse"),
                 })
        {
            _api.Ai.Respond = respond;
            using var response = await Post(Token(_m), new { });
            Assert.Equal(status, response.StatusCode);
            var text = await response.Content.ReadAsStringAsync();
            Assert.Equal(title, JsonDocument.Parse(text).RootElement.GetProperty("title").GetString());
            Assert.DoesNotContain(AiApiFactory.ApiKey, text);
        }
        _api.Ai.Respond = _ => ConversationAiTests.Completion(new
        {
            headline = "ZEBRA Holdings is at risk", priorities = new[] { "Call Quincy Privateperson" }, riskWatch = "ZEBRA Holdings renewal stalled.",
        });
        using (var ok = await Post(Token(_m), new { })) { Assert.Equal(HttpStatusCode.OK, ok.StatusCode); }

        Assert.Equal(auditBefore, await _api.WithDb(_tenant, db => db.Set<CRM.Audit.AuditLog>().CountAsync()));
        var events = _api.Logs.Events.Skip(logsBefore).ToList();
        Assert.Contains(events, e => e.Contains("AI executive brief: {Outcome}") && e.Contains("Timeout"));
        Assert.All(events, e =>
        {
            Assert.DoesNotContain("METRICS", e);
            Assert.DoesNotContain("Use only the numbers given", e);
            Assert.DoesNotContain(AiApiFactory.ApiKey, e);
            Assert.DoesNotContain("ZEBRA", e);
            Assert.DoesNotContain("Quincy", e);
        });
    }

    [Fact]
    public async Task Each_user_has_the_AI_rate_limit()
    {
        _api.Ai.Respond = _ => ConversationAiTests.Completion(Brief);
        var admin = Token(Guid.NewGuid().ToString(), "CRM.Admin"); // a user of its own
        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 31; i++)
        {
            using var response = await Post(admin, new { });
            statuses.Add(response.StatusCode);
        }
        Assert.All(statuses.Take(30), s => Assert.Equal(HttpStatusCode.OK, s));
        Assert.Equal(HttpStatusCode.TooManyRequests, statuses[^1]);
        using var manager = await Post(Token(_m), new { });
        Assert.Equal(HttpStatusCode.OK, manager.StatusCode);
    }

    // ---- helpers ----

    private string Token(string user, string? roles = null) =>
        roles is null ? _api.Token(tenantId: _tenant, userId: user) : _api.Token(tenantId: _tenant, userId: user, roles: roles);

    private async Task<HttpResponseMessage> Post(string token, object body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{_tenant}/CRM/ExecutiveSummary/v1/ai/brief") { Content = JsonContent.Create(body) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private static (string System, string User) Prompts(FakeGraphApi.Call call)
    {
        var messages = JsonDocument.Parse(call.Body!).RootElement.GetProperty("messages");
        return (messages[0].GetProperty("content").GetString()!, messages[1].GetProperty("content").GetString()!);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();
}

/// <summary>Without an AI provider (the default): 503 AiNotConfigured, before the summary is computed.</summary>
public sealed class ExecutiveBriefUnconfiguredTests : IClassFixture<CrmApiFactory>
{
    private readonly CrmApiFactory _api;

    public ExecutiveBriefUnconfiguredTests(CrmApiFactory api) => _api = api;

    [Fact]
    public async Task The_brief_answers_503_AiNotConfigured()
    {
        var client = _api.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{CrmApiFactory.DevTenant}/CRM/ExecutiveSummary/v1/ai/brief")
        {
            Content = JsonContent.Create(new { }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: CrmApiFactory.ManagerId));
        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("AiNotConfigured", JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("title").GetString());
    }
}
