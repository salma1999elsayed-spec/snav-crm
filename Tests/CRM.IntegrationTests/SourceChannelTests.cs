using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Conversations;
using CRM.Shared;
using Lead = CRM.Models.Lead;
using Opportunity = CRM.Models.Opportunity;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step B1: channel attribution (SourceChannel) on leads and opportunities: stamped by a conversation's create-lead and
/// by web-to-lead, Manual for other creates, explicit values normalized or refused, carried over on conversion, shown
/// on the read DTOs, and the migration's backfill. Every test tags its records with a run prefix; all are removed.
/// </summary>
public sealed class SourceChannelTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string ChannelPrefix = "t-b1 ";

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = $"b1{Guid.NewGuid():N}"[..12];
    private readonly List<Guid> _leads = new();
    private readonly List<(string Tenant, Guid Id)> _dev2Leads = new();
    private readonly List<Guid> _opportunities = new();

    public SourceChannelTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string ManagerToken => _api.Token(userId: CrmApiFactory.ManagerId);
    /// <summary>The dev manager as a workspace admin (an API key's owner must be a user of the workspace).</summary>
    private string AdminToken => _api.Token(userId: CrmApiFactory.ManagerId, roles: "CRM.Admin");

    public System.Threading.Tasks.Task InitializeAsync() => System.Threading.Tasks.Task.CompletedTask;

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        // Conversations of both workspaces first: one test links a Dev lead from a Dev2 conversation.
        foreach (var tenant in new[] { Dev, Dev2 })
        {
            await _api.WithDb(tenant, db => db.Set<Conversation>()
                .Where(c => db.Set<ChannelAccount>().Any(a => a.Id == c.ChannelAccountId && a.Name.StartsWith(ChannelPrefix)))
                .ExecuteDeleteAsync()); // messages cascade
        }
        foreach (var tenant in new[] { Dev, Dev2 })
        {
            await _api.WithDb(tenant, async db =>
            {
                await db.Set<Lead>().Where(l => _leads.Contains(l.Id) || (l.Email != null && l.Email.StartsWith(_run))).ExecuteDeleteAsync();
                await db.Set<Opportunity>().Where(o => _opportunities.Contains(o.Id) || (o.Name != null && o.Name.StartsWith(_run))).ExecuteDeleteAsync();
                return await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(ChannelPrefix)).ExecuteDeleteAsync();
            });
        }
    }

    [Theory]
    [InlineData("WhatsApp", "WhatsApp")]
    [InlineData("whatsapp", "WhatsApp")]
    [InlineData(" E-MAIL ", "Email")]
    [InlineData("mail", "Email")]
    [InlineData("linked_in", "LinkedIn")]
    [InlineData("website", "Web")]
    [InlineData("unknown", "Unknown")]
    [InlineData("manual", "Manual")]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Values_are_normalized_to_the_canonical_names(string? given, string? expected)
    {
        Assert.True(SourceChannels.TryNormalize(given, out var canonical));
        Assert.Equal(expected, canonical);
    }

    [Theory]
    [InlineData("Fax")]
    [InlineData("Telegram")]
    [InlineData("Web; DROP TABLE")]
    public void Other_values_are_not_channels(string given)
    {
        Assert.False(SourceChannels.TryNormalize(given, out _));
        Assert.Throws<BuildingBlocks.Exceptions.ValidationException>(() => SourceChannels.NormalizeOrThrow(given));
    }

    [Fact]
    public void A_converted_opportunity_takes_the_lead_s_channel_unless_it_has_a_real_one()
    {
        Assert.Equal("WhatsApp", SourceChannels.ForConvertedOpportunity("Manual", "WhatsApp"));
        Assert.Equal("WhatsApp", SourceChannels.ForConvertedOpportunity("Unknown", "WhatsApp"));
        Assert.Equal("Email", SourceChannels.ForConvertedOpportunity("Email", "WhatsApp"));
        Assert.Equal("Manual", SourceChannels.ForConvertedOpportunity("Manual", "Unknown"));
    }

    [Theory]
    [InlineData(ChannelType.WhatsApp, "WhatsApp")]
    [InlineData(ChannelType.Email, "Email")]
    [InlineData(ChannelType.Sandbox, "Sandbox")]
    public async Task Create_lead_from_a_conversation_stamps_its_channel(ChannelType type, string expected)
    {
        var channel = await Channel(Dev, type);
        var conversation = await Conversation(Dev, channel, $"{_run}-{type}@example.com".ToLowerInvariant());

        using var created = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{conversation}/create-lead", ManagerToken, new { company = "B1 Co" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var leadId = (await Json(created)).RootElement.GetProperty("leadId").GetGuid();
        _leads.Add(leadId);

        Assert.Equal(expected, (await _api.WithDb(db => db.Set<Lead>().AsNoTracking().SingleAsync(l => l.Id == leadId))).SourceChannel);
        var read = await Get(Dev, $"Leads/v1/{leadId}", ManagerToken);
        Assert.Equal(expected, read.RootElement.GetProperty("sourceChannel").GetString());
    }

    [Fact]
    public async Task Web_to_lead_stamps_Web()
    {
        using var keyResponse = await Send(HttpMethod.Post, Dev, "ApiKeys/v1", AdminToken, new { name = $"{_run} form", scopes = new[] { "leads:create" } });
        Assert.Equal(HttpStatusCode.Created, keyResponse.StatusCode);
        var key = (await Json(keyResponse)).RootElement.GetProperty("key").GetString()!;
        var email = $"{_run}-web@example.com";

        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{Dev}/CRM/WebToLead/v1")
        {
            Content = JsonContent.Create(new { firstName = "Web", lastName = "Visitor", company = "B1 Web Co", email }),
        };
        request.Headers.Add("X-Api-Key", key);
        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);

        var lead = await _api.WithDb(db => db.Set<Lead>().AsNoTracking().SingleAsync(l => l.Email == email));
        _leads.Add(lead.Id);
        Assert.Equal("Web", lead.SourceChannel);
    }

    [Fact]
    public async Task A_lead_created_or_edited_by_hand_is_Manual_or_the_normalized_value_given()
    {
        var manual = await NewLead("manual", sourceChannel: null);
        Assert.Equal("Manual", await LeadChannel(manual));
        var given = await NewLead("given", sourceChannel: " whatsapp ");
        Assert.Equal("WhatsApp", await LeadChannel(given));

        using (var invalid = await Send(HttpMethod.Post, Dev, "Leads/v1", ManagerToken,
                   new { firstName = "Bad", lastName = "Channel", company = "B1 Co", email = $"{_run}-bad@example.com", sourceChannel = "Fax" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
            Assert.Contains("SourceChannel must be one of", await invalid.Content.ReadAsStringAsync());
        }
        Assert.False(await _api.WithDb(db => db.Set<Lead>().AnyAsync(l => l.Email == $"{_run}-bad@example.com")));

        // An edit with a channel changes it (normalized); one without keeps it; an invalid one is refused.
        Assert.Equal(HttpStatusCode.OK, (await UpdateLead(manual, "linkedin")).StatusCode);
        Assert.Equal("LinkedIn", await LeadChannel(manual));
        Assert.Equal(HttpStatusCode.OK, (await UpdateLead(manual, null)).StatusCode);
        Assert.Equal("LinkedIn", await LeadChannel(manual));
        using (var bad = await UpdateLead(manual, "Pigeon"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
        }
        Assert.Equal("LinkedIn", await LeadChannel(manual));
    }

    [Fact]
    public async Task An_opportunity_is_Manual_or_the_normalized_value_given_and_shows_it()
    {
        var manual = await NewOpportunity("manual", sourceChannel: null);
        var given = await NewOpportunity("given", sourceChannel: "INSTAGRAM");
        Assert.Equal("Manual", await OpportunityChannel(manual));
        Assert.Equal("Instagram", await OpportunityChannel(given));
        Assert.Equal("Instagram", (await Get(Dev, $"Opportunitys/v1/{given}", ManagerToken)).RootElement.GetProperty("sourceChannel").GetString());

        var (account, stage) = await AccountAndStage();
        using (var invalid = await Send(HttpMethod.Post, Dev, "Opportunitys/v1", ManagerToken, new
               {
                   name = $"{_run} invalid", accountId = account, opportunityStageId = stage, expectedCloseDate = DateTime.UtcNow.AddDays(30),
                   sourceChannel = "Carrier pigeon",
               }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        }

        using (var edit = await Send(HttpMethod.Put, Dev, "Opportunitys/v1", ManagerToken, new { id = manual, name = $"{_run} manual", sourceChannel = "web" }))
        {
            Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        }
        Assert.Equal("Web", await OpportunityChannel(manual));
        using (var keep = await Send(HttpMethod.Put, Dev, "Opportunitys/v1", ManagerToken, new { id = manual, name = $"{_run} manual" }))
        {
            Assert.Equal(HttpStatusCode.OK, keep.StatusCode);
        }
        Assert.Equal("Web", await OpportunityChannel(manual));
    }

    [Fact]
    public async Task Converting_a_lead_carries_its_channel_to_the_opportunity()
    {
        // The conversion creates the opportunity itself.
        var whatsapp = await NewLead("convert", sourceChannel: "WhatsApp");
        using (var converted = await Send(HttpMethod.Post, Dev, "Leads/v1/ConvLeadToOpport", ManagerToken, new { id = whatsapp }))
        {
            Assert.Equal(HttpStatusCode.OK, converted.StatusCode);
        }
        var opportunity = (await _api.WithDb(db => db.Set<Lead>().AsNoTracking().SingleAsync(l => l.Id == whatsapp))).ConvertedOpportunityId!.Value;
        _opportunities.Add(opportunity);
        Assert.Equal("WhatsApp", await OpportunityChannel(opportunity));

        // The web client creates the opportunity first (Manual by default) and only records the conversion: it takes the lead's.
        var email = await NewLead("client", sourceChannel: "Email");
        var clientMade = await NewOpportunity("client", sourceChannel: null);
        using (var recorded = await Send(HttpMethod.Post, Dev, "Leads/v1/ConvLeadToOpport", ManagerToken,
                   new { id = email, skipOpportunity = true, opportunityId = clientMade }))
        {
            Assert.Equal(HttpStatusCode.OK, recorded.StatusCode);
        }
        Assert.Equal("Email", await OpportunityChannel(clientMade));

        // An opportunity created with a real channel of its own keeps it.
        var web = await NewLead("keeps", sourceChannel: "Web");
        var own = await NewOpportunity("own", sourceChannel: "LinkedIn");
        using (var kept = await Send(HttpMethod.Post, Dev, "Leads/v1/ConvLeadToOpport", ManagerToken,
                   new { id = web, skipOpportunity = true, opportunityId = own }))
        {
            Assert.Equal(HttpStatusCode.OK, kept.StatusCode);
        }
        Assert.Equal("LinkedIn", await OpportunityChannel(own));
    }

    [Fact]
    public async Task Another_workspace_cannot_read_or_stamp_a_lead()
    {
        var lead = await NewLead("isolated", sourceChannel: "Sandbox");
        var dev2Admin = _api.Token(tenantId: Dev2, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

        using (var read = await Send(HttpMethod.Get, Dev2, $"Leads/v1/{lead}", dev2Admin))
        {
            Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
            var body = await read.Content.ReadAsStringAsync();
            Assert.DoesNotContain("Sandbox", body); // nothing of the lead itself (the 404 names only the id asked for)
            Assert.DoesNotContain(_run, body);
        }
        using (var edit = await Send(HttpMethod.Put, Dev2, "Leads/v1", dev2Admin,
                   new { id = lead, firstName = "X", lastName = "Y", company = "Z", sourceChannel = "WhatsApp" }))
        {
            Assert.NotEqual(HttpStatusCode.OK, edit.StatusCode);
        }
        Assert.Equal("Sandbox", await LeadChannel(lead));

        // A conversation of another workspace cannot be turned into a lead from this one.
        var dev2Channel = await Channel(Dev2, ChannelType.WhatsApp);
        var dev2Conversation = await Conversation(Dev2, dev2Channel, $"{_run}-dev2@example.com");
        using var crossed = await Send(HttpMethod.Post, Dev, $"Conversations/v1/{dev2Conversation}/create-lead", ManagerToken);
        Assert.Equal(HttpStatusCode.NotFound, crossed.StatusCode);
    }

    [Fact]
    public async Task The_backfill_uses_conversations_the_Web_source_and_conversions_within_the_workspace_only()
    {
        var email = await Channel(Dev, ChannelType.Email);
        var sandbox = await Channel(Dev, ChannelType.Sandbox);
        var dev2WhatsApp = await Channel(Dev2, ChannelType.WhatsApp);

        var fromConversation = await NewLead("bf-conv", sourceChannel: null);
        var fromWebSource = await NewLead("bf-web", sourceChannel: null);
        var noEvidence = await NewLead("bf-none", sourceChannel: null);
        var crossTenant = await NewLead("bf-cross", sourceChannel: null);
        var alreadySet = await NewLead("bf-set", sourceChannel: "Manual");
        var converted = await NewOpportunity("bf-converted", sourceChannel: null);
        var webText = await NewOpportunity("bf-webtext", sourceChannel: null);
        var linked = await NewOpportunity("bf-linked", sourceChannel: null);
        var untouched = await NewOpportunity("bf-untouched", sourceChannel: null);

        var webSource = await _api.WithDb(db => db.Set<CRM.Models.LeadSource>().Where(s => s.Description == "Web").Select(s => s.Id).FirstAsync());
        await _api.WithDb(async db =>
        {
            // As rows from before B1: no channel yet, with the evidence the backfill reads.
            await db.Set<Lead>().Where(l => new[] { fromConversation, fromWebSource, noEvidence, crossTenant }.Contains(l.Id))
                .ExecuteUpdateAsync(s => s.SetProperty(l => l.SourceChannel, SourceChannels.Unknown));
            await db.Set<Lead>().Where(l => l.Id == fromWebSource || l.Id == alreadySet).ExecuteUpdateAsync(s => s.SetProperty(l => l.LeadSourceId, webSource));
            await db.Set<Lead>().Where(l => l.Id == fromConversation).ExecuteUpdateAsync(s => s.SetProperty(l => l.ConvertedOpportunityId, converted));
            await db.Set<Opportunity>().Where(o => new[] { converted, webText, linked, untouched }.Contains(o.Id))
                .ExecuteUpdateAsync(s => s.SetProperty(o => o.SourceChannel, SourceChannels.Unknown));
            return await db.Set<Opportunity>().Where(o => o.Id == webText).ExecuteUpdateAsync(s => s.SetProperty(o => o.LeadSource, " Web "));
        });
        await Conversation(Dev, email, $"{_run}-bf1@example.com", lead: fromConversation);
        await Conversation(Dev, sandbox, $"{_run}-bf2@example.com", opportunity: linked);
        await Conversation(Dev2, dev2WhatsApp, $"{_run}-bf3@example.com", lead: crossTenant); // another workspace's: not evidence

        await _api.WithDb(db => db.Database.ExecuteSqlRawAsync(SourceChannelBackfill.Sql));
        await _api.WithDb(db => db.Database.ExecuteSqlRawAsync(SourceChannelBackfill.Sql)); // again: nothing changes

        Assert.Equal("Email", await LeadChannel(fromConversation));
        Assert.Equal("Web", await LeadChannel(fromWebSource));
        Assert.Equal("Unknown", await LeadChannel(noEvidence));
        Assert.Equal("Unknown", await LeadChannel(crossTenant));
        Assert.Equal("Manual", await LeadChannel(alreadySet));
        Assert.Equal("Email", await OpportunityChannel(converted));
        Assert.Equal("Web", await OpportunityChannel(webText));
        Assert.Equal("Sandbox", await OpportunityChannel(linked));
        Assert.Equal("Unknown", await OpportunityChannel(untouched));
    }

    // ---- fixtures ----

    private Task<Guid> Channel(string tenant, ChannelType type) => _api.WithDb(tenant, async db =>
    {
        var account = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = type, Name = ChannelPrefix + type, CreatedBy = "0" };
        db.Add(account);
        await db.SaveChangesAsync();
        return account.Id;
    });

    private Task<Guid> Conversation(string tenant, Guid channel, string handle, Guid? lead = null, Guid? opportunity = null) => _api.WithDb(tenant, async db =>
    {
        var now = DateTime.UtcNow;
        var conversation = new Conversation
        {
            Id = Guid.NewGuid(), ChannelAccountId = channel, ExternalThreadId = handle, CustomerHandle = handle, CustomerDisplayName = "Bea One",
            Status = ConversationStatus.Open, LeadId = lead, OpportunityId = opportunity, LastMessageAt = now, FirstInboundAt = now,
            FirstResponseDueAt = now.AddMinutes(15), UnreadCount = 1, CreatedBy = "0",
        };
        db.Add(conversation);
        await db.SaveChangesAsync();
        return conversation.Id;
    });

    private async Task<Guid> NewLead(string tag, string? sourceChannel)
    {
        using var response = await Send(HttpMethod.Post, Dev, "Leads/v1", ManagerToken,
            new { firstName = "Bea", lastName = tag, company = "B1 Co", email = $"{_run}-{tag}@example.com", sourceChannel });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await Json(response);
        var id = json.RootElement.GetProperty("id").GetGuid();
        _leads.Add(id);
        return id;
    }

    private Task<HttpResponseMessage> UpdateLead(Guid id, string? sourceChannel) =>
        Send(HttpMethod.Put, Dev, "Leads/v1", ManagerToken, new { id, firstName = "Bea", lastName = "manual", company = "B1 Co", sourceChannel });

    private async Task<(Guid Account, Guid Stage)> AccountAndStage() => await _api.WithDb(async db =>
    {
        var stage = (await db.Set<CRM.Models.OpportunityStage>().AsNoTracking().Select(s => new { s.Id, s.Description }).ToListAsync())
            .First(s => !(s.Description ?? "").Contains("Closed", StringComparison.OrdinalIgnoreCase)).Id;
        var account = await db.Set<CRM.Models.Account>().AsNoTracking().OrderBy(a => a.Id).Select(a => a.Id).FirstAsync();
        return (account, stage);
    });

    private async Task<Guid> NewOpportunity(string tag, string? sourceChannel)
    {
        var (_, stage) = await AccountAndStage();
        var accounts = await _api.WithDb(db => db.Set<CRM.Models.Account>().AsNoTracking().OrderBy(a => a.Id).Select(a => a.Id).Take(10).ToListAsync());
        foreach (var account in accounts) // the first account that takes opportunities (not a Competitor)
        {
            using var response = await Send(HttpMethod.Post, Dev, "Opportunitys/v1", ManagerToken, new
            {
                name = $"{_run} {tag}", accountId = account, opportunityStageId = stage, expectedCloseDate = DateTime.UtcNow.AddDays(30), sourceChannel,
            });
            if (response.StatusCode != HttpStatusCode.OK) continue;
            var id = (await Json(response)).RootElement.GetProperty("id").GetGuid();
            _opportunities.Add(id);
            return id;
        }
        throw new InvalidOperationException("No account in the dev workspace takes opportunities.");
    }

    private Task<string> LeadChannel(Guid id) =>
        _api.WithDb(db => db.Set<Lead>().AsNoTracking().Where(l => l.Id == id).Select(l => l.SourceChannel).SingleAsync());

    private Task<string> OpportunityChannel(Guid id) =>
        _api.WithDb(db => db.Set<Opportunity>().AsNoTracking().Where(o => o.Id == id).Select(o => o.SourceChannel).SingleAsync());

    // ---- helpers ----

    private async Task<JsonDocument> Get(string tenant, string path, string token)
    {
        using var response = await Send(HttpMethod.Get, tenant, path, token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await Json(response);
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string tenant, string path, string token, object? body = null)
    {
        using var request = new HttpRequestMessage(method, $"/api/{tenant}/CRM/{path}");
        if (body is not null) request.Content = JsonContent.Create(body);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());
}
