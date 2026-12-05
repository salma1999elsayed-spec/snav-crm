using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// UI audit, phase 1: the standard REST routes the client calls ({Entities}/v1/...) answer from the existing handlers
/// (the verb-named routes stay), the account's Currency is MyCRM's own field, and the reference currencies are seeded.
/// </summary>
public sealed class StandardRoutesPhase1Tests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public StandardRoutesPhase1Tests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string Manager => _api.Token();

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, object? body, string? token = null)
    {
        using var request = new HttpRequestMessage(method, $"/api/{Dev}/CRM/{path}")
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token ?? Manager);
        return await _client.SendAsync(request);
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    /// <summary>The rows of a list answer: a bare array, { items }, or the envelope's data.items.</summary>
    private static JsonElement[] Rows(JsonElement body)
    {
        if (body.ValueKind == JsonValueKind.Array) return body.EnumerateArray().ToArray();
        if (body.TryGetProperty("items", out var items)) return items.EnumerateArray().ToArray();
        if (body.TryGetProperty("data", out var data)) return Rows(data);
        return Array.Empty<JsonElement>();
    }

    [Theory]
    [InlineData("AccountTypes/v1/all")]
    [InlineData("AccountClassifications/v1/all")]
    [InlineData("AccountLifecycleStatuses/v1/all")]
    [InlineData("ActivityPrioritys/v1/all")]
    [InlineData("ActivityStates/v1/all")]
    [InlineData("ActivityTypes/v1/all")]
    [InlineData("OpportunityState/v1/all")]
    [InlineData("OpportunityTypes/v1/all")]
    [InlineData("TaskPrioritys/v1/all")]
    [InlineData("Currencies/v1/all")]
    public async Task Each_dropdown_list_answers_on_its_standard_route_with_the_workspace_rows(string path)
    {
        using var response = await Send(HttpMethod.Post, path, new { });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotEmpty(Rows(await Json(response)));
    }

    [Theory]
    [InlineData("Departments/v1/page")]
    [InlineData("UserManagements/v1/page")]
    [InlineData("ModuleParameters/v1/all")]
    public async Task The_renamed_lists_answer(string path)
    {
        using var response = await Send(HttpMethod.Post, path, new { pageIndex = 1, pageSize = 10 });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task The_reference_currencies_are_seeded_with_USD_as_the_corporate_one()
    {
        var codes = await _api.WithDb(db => db.Set<CRM.Models.Currency>().Select(c => c.Code).ToListAsync());
        Assert.Superset(new HashSet<string> { "USD", "EUR", "GBP", "SAR", "AED", "EGP" }, codes.ToHashSet());
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.Currency>().AnyAsync(c => c.Code == "USD" && c.IsCorporate)));
    }

    [Fact]
    public async Task A_lead_source_is_created_on_LeadSources_v1_and_listed_there()
    {
        var code = $"P1{Guid.NewGuid():N}"[..10];
        using var created = await Send(HttpMethod.Post, "LeadSources/v1", new { code, description = $"Phase 1 {code}", arabicDescription = "" });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        using var list = await Send(HttpMethod.Post, "LeadSources/v1/all", new { });
        Assert.Contains(Rows(await Json(list)), r => r.TryGetProperty("code", out var c) && c.GetString() == code);
    }

    [Fact]
    public async Task Notifications_are_the_signed_in_users_own_list_count_and_read_flag()
    {
        var mine = await _api.WithDb(async db =>
        {
            var note = new CRM.Models.Notification(CrmApiFactory.ManagerId, "Phase 1 note", "Body", "Lead", Guid.NewGuid());
            db.Add(note);
            db.Add(new CRM.Models.Notification(CrmApiFactory.RepId, "Someone else's", "Body", "Lead", Guid.NewGuid()));
            await db.SaveChangesAsync();
            return note.Id;
        });

        using (var list = await Send(HttpMethod.Post, "Notifications/v1/GetAll", new { userId = "", unreadOnly = true }))
        {
            Assert.Equal(HttpStatusCode.OK, list.StatusCode);
            var rows = Rows(await Json(list));
            Assert.Contains(rows, r => r.GetProperty("id").GetGuid() == mine);
            Assert.DoesNotContain(rows, r => r.GetProperty("title").GetString() == "Someone else's");
        }

        int before;
        using (var count = await Send(HttpMethod.Post, "Notifications/v1/GetUnreadNotificationCount", new { userId = "" }))
        {
            Assert.Equal(HttpStatusCode.OK, count.StatusCode);
            before = (await Json(count)).GetProperty("count").GetInt32();
            Assert.True(before >= 1);
        }

        using (var read = await Send(HttpMethod.Post, "Notifications/v1/MarkNotificationAsRead", new { id = mine }))
        {
            Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        }
        using var after = await Send(HttpMethod.Post, "Notifications/v1/GetUnreadNotificationCount", new { userId = "" });
        Assert.Equal(before - 1, (await Json(after)).GetProperty("count").GetInt32());
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.Notification>().Where(n => n.Id == mine).Select(n => n.IsRead).SingleAsync()));
    }

    [Fact]
    public async Task The_activity_timeline_and_the_calendar_answer_on_the_Tasks_routes()
    {
        var leadId = await _api.WithDb(db => db.Set<CRM.Models.Lead>().Select(l => l.Id).FirstAsync());
        using (var timeline = await Send(HttpMethod.Post, "Tasks/v1/GetActivityTimeline", new { leadId }))
        {
            Assert.Equal(HttpStatusCode.OK, timeline.StatusCode);
        }
        using var calendar = await Send(HttpMethod.Post, "Tasks/v1/GetCalendar",
            new { startDate = DateTime.UtcNow.AddDays(-30), endDate = DateTime.UtcNow.AddDays(30), ownerId = (string?)null });
        Assert.Equal(HttpStatusCode.OK, calendar.StatusCode);
    }

    [Fact]
    public async Task The_discount_approvals_of_a_deal_answer_on_their_standard_route()
    {
        var opportunityId = await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Select(o => o.Id).FirstAsync());
        using var response = await Send(HttpMethod.Post, "DiscountApprovals/v1/GetAll", new { opportunityId });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Accepting_a_mail_that_is_not_there_is_the_handlers_answer_not_a_missing_route()
    {
        using var response = await Send(HttpMethod.Post, "Mails/v1/AcceptMail", new { id = Guid.NewGuid() });
        Assert.NotEqual(HttpStatusCode.MethodNotAllowed, response.StatusCode);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain("\"detail\":\"Not Found\"", body); // the framework's page for a route it does not have
        }
    }

    [Fact]
    public async Task An_account_keeps_a_currency_of_the_workspace_refuses_an_unknown_one_and_can_clear_it()
    {
        using var created = await Send(HttpMethod.Post, "Accounts/v1", new { name = $"Currency {Guid.NewGuid():N}"[..20], currencyCode = "sar" });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var body = await Json(created);
        var account = body.TryGetProperty("data", out var data) ? data : body;
        var id = account.GetProperty("id").GetGuid();
        Assert.Equal("SAR", await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.Id == id).Select(a => a.CurrencyCode).SingleAsync()));

        using (var unknown = await Send(HttpMethod.Post, "Accounts/v1", new { name = "Bad currency", currencyCode = "XYZ" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
            Assert.Contains("is not one of this workspace's currencies", await unknown.Content.ReadAsStringAsync());
        }

        using (var changed = await Send(HttpMethod.Put, "Accounts/v1", new { id, name = "Currency changed", currencyCode = "EGP" }))
        {
            Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        }
        Assert.Equal("EGP", await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.Id == id).Select(a => a.CurrencyCode).SingleAsync()));

        using (var kept = await Send(HttpMethod.Put, "Accounts/v1", new { id, name = "Currency kept" }))
        {
            Assert.Equal(HttpStatusCode.OK, kept.StatusCode);
        }
        Assert.Equal("EGP", await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.Id == id).Select(a => a.CurrencyCode).SingleAsync()));

        using (var cleared = await Send(HttpMethod.Put, "Accounts/v1", new { id, name = "Currency cleared", clearedFields = new[] { "currencyCode" } }))
        {
            Assert.Equal(HttpStatusCode.OK, cleared.StatusCode);
        }
        Assert.Null(await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.Id == id).Select(a => a.CurrencyCode).SingleAsync()));

        using var read = await Send(HttpMethod.Get, $"Accounts/v1/{id}", null);
        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
    }
}
