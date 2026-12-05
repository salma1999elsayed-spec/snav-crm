using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// UI audit, phase 5: the routes behind URLs the screens build at run time (tools/ui-audit/dynamic-calls.js) answer with
/// the bodies the screens send, and history records real changes.
/// </summary>
public sealed class StandardRoutesPhase5Tests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = Guid.NewGuid().ToString("N")[..10];

    public StandardRoutesPhase5Tests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private async Task<JsonElement> Ok(HttpMethod method, string path, object? body)
    {
        using var request = new HttpRequestMessage(method, $"/api/{Dev}/CRM/{path}") { Content = body is null ? null : JsonContent.Create(body) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token());
        using var response = await _client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"{method} {path}: {(int)response.StatusCode} {text}");
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private static JsonElement[] Items(JsonElement body) =>
        (body.ValueKind == JsonValueKind.Array ? body : body.TryGetProperty("items", out var items) ? items : body.GetProperty("data").GetProperty("items"))
        .EnumerateArray().ToArray();

    private static Guid Id(JsonElement body) =>
        (body.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object ? data : body).GetProperty("id").GetGuid();

    [Fact]
    public async Task The_record_pickers_search_and_name_accounts_and_contacts()
    {
        var accountId = Id(await Ok(HttpMethod.Post, "Accounts/v1", new { name = $"P5 Picker {_run}" }));
        var contactId = Id(await Ok(HttpMethod.Post, "Contacts/v1", new { accountId, firstName = "Hana", lastName = $"P5 {_run}", email = $"p5.{_run}@example.com" }));

        var accounts = Items(await Ok(HttpMethod.Post, "Accounts/v1/lookup/page", new { pageIndex = 1, pageSize = 10, search = $"P5 Picker {_run}" }));
        Assert.Equal($"P5 Picker {_run}", Assert.Single(accounts).GetProperty("text").GetString());
        var contacts = Items(await Ok(HttpMethod.Post, "Contacts/v1/lookup/page", new { pageIndex = 1, pageSize = 10, search = $"P5 {_run}" }));
        Assert.Equal(contactId, Assert.Single(contacts).GetProperty("id").GetGuid());
        var named = Items(await Ok(HttpMethod.Post, "Contacts/v1/lookup/getallbyids", new { ids = new[] { contactId.ToString() } }));
        Assert.Contains($"P5 {_run}", Assert.Single(named).GetProperty("text").GetString());
        Assert.NotEmpty(Items(await Ok(HttpMethod.Post, "Sectors/v1/lookup/all", new { })));
    }

    [Fact]
    public async Task A_lead_is_invited_to_a_meeting_and_listed_for_the_invite_picker()
    {
        var leadId = Id(await Ok(HttpMethod.Post, "Leads/v1", new { firstName = "P5", lastName = $"Lead {_run}", company = $"P5 Co {_run}", email = $"p5.lead.{_run}@example.com" }));
        Assert.Contains(Items(await Ok(HttpMethod.Post, "Leads/v1/all", new { })), l => l.GetProperty("id").GetGuid() == leadId);

        var activityId = await _api.WithDb(db => db.Set<CRM.Models.Activity>().Select(a => a.Id).FirstAsync());
        var invite = Id(await Ok(HttpMethod.Post, "ActivityLeadAttendees/v1", new { activityId, leadId }));
        Assert.Contains(Items(await Ok(HttpMethod.Post, "ActivityLeadAttendees/v1/all", new { activityId })), a => a.GetProperty("leadId").GetGuid() == leadId);
        await Ok(HttpMethod.Delete, $"ActivityLeadAttendees/v1/{invite}", null);
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.ActivityLeadAttendee>().AnyAsync(a => a.Id == invite)));
    }

    [Fact]
    public async Task A_deal_state_change_posted_as_the_deal_page_sends_it_is_stored_and_its_stage_change_is_in_history()
    {
        var accountId = Id(await Ok(HttpMethod.Post, "Accounts/v1", new { name = $"P5 Deal Co {_run}" }));
        var stages = await _api.WithDb(db => db.Set<CRM.Models.OpportunityStage>().OrderBy(s => s.Code).Select(s => s.Id).Take(2).ToListAsync());
        var dealId = Id(await Ok(HttpMethod.Post, "Opportunitys/v1", new { description = $"P5 Deal {_run}", accountId, opportunityStageId = stages[0], expectedCloseDate = DateTime.UtcNow.AddDays(30) }));
        var before = await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == dealId).Select(o => o.OpportunityStateId).SingleAsync());
        var state = await _api.WithDb(db => db.Set<CRM.OpportunityState.Models.OpportunityState>().Where(s => s.Id != before).Select(s => s.Id).FirstAsync());

        await Ok(HttpMethod.Post, "Opportunitys/v1/ChangeOpportunityState", new { id = dealId, stateId = state });
        Assert.Equal(state, await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == dealId).Select(o => o.OpportunityStateId).SingleAsync()));

        await Ok(HttpMethod.Put, "Opportunitys/v1", new { id = dealId, description = $"P5 Deal {_run}", opportunityStageId = stages[1] });
        var history = Items(await Ok(HttpMethod.Post, "RecordHistories/v1/all", new { entityName = "Opportunity", recordId = dealId }));
        Assert.Contains(history, h => h.GetProperty("field").GetString() == "Stage"
            && !string.IsNullOrEmpty(h.GetProperty("oldValue").GetString()) && h.GetProperty("oldValue").GetString() != h.GetProperty("newValue").GetString());
    }
}
