using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// UI audit, phase 4 (service): cases on accounts and contacts, knowledge articles attached to cases, escalations,
/// queues with members and lead assignment rules answer on their standard REST routes from the existing handlers, and
/// what they write is in the database.
/// </summary>
public sealed class StandardRoutesPhase4Tests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = Guid.NewGuid().ToString("N")[..10];

    public StandardRoutesPhase4Tests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, object? body)
    {
        using var request = new HttpRequestMessage(method, $"/api/{Dev}/CRM/{path}")
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token());
        return await _client.SendAsync(request);
    }

    private async Task<JsonElement> Ok(HttpMethod method, string path, object? body)
    {
        using var response = await Send(method, path, body);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"{method} {path}: {(int)response.StatusCode} {text}");
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private static JsonElement[] Items(JsonElement body) => body.GetProperty("items").EnumerateArray().ToArray();

    private static Guid Id(JsonElement body) => body.GetProperty("id").GetGuid();

    private static object F(object value, int op = 0) => new { value = value.ToString(), conOp = op };

    [Fact]
    public async Task A_queue_takes_record_types_and_members_and_a_rule_routes_leads_to_it()
    {
        var queue = await Ok(HttpMethod.Post, "Queues/v1", new { name = $"P4 Queue {_run}", description = "", isActive = true, supportedObjects = new[] { "Case", "lead" } });
        var queueId = Id(queue);
        Assert.Equal(new[] { "case", "lead" }, queue.GetProperty("supportedObjects").EnumerateArray().Select(e => e.GetString()));
        await Ok(HttpMethod.Put, "Queues/v1", new { id = queueId, name = $"P4 Queue {_run} v2", description = "x", isActive = true, supportedObjects = new[] { "case" } });
        Assert.Equal("case", await _api.WithDb(db => db.Set<CRM.Models.Queue>().Where(q => q.Id == queueId).Select(q => q.SupportedObjects).SingleAsync()));

        var member = Id(await Ok(HttpMethod.Post, "QueueMembers/v1", new { queueId, userId = CrmApiFactory.RepId }));
        Assert.Single(Items(await Ok(HttpMethod.Post, "QueueMembers/v1/GetAll", new { queueId })));
        await Ok(HttpMethod.Delete, $"QueueMembers/v1/{member}", null);
        Assert.Empty(Items(await Ok(HttpMethod.Post, "QueueMembers/v1/GetAll", new { queueId })));

        // A new rule answers with its queue's name (the list shows it without a reload).
        var rule = await Ok(HttpMethod.Post, "AssignmentRules/v1", new { name = $"P4 Rule {_run}", entityType = "Lead", fieldName = "Country", @operator = "Equals", fieldValue = "Egypt", targetQueueId = queueId, priority = 1, isActive = true });
        Assert.Equal($"P4 Queue {_run} v2", rule.GetProperty("targetQueueName").GetString());
        await Ok(HttpMethod.Put, "AssignmentRules/v1", new { id = Id(rule), name = $"P4 Rule {_run}", fieldName = "City", @operator = "Equals", fieldValue = "Cairo", targetQueueId = queueId, priority = 2, isActive = false });
        var listed = Items(await Ok(HttpMethod.Post, "AssignmentRules/v1/all", new { })).Single(r => Id(r) == Id(rule));
        Assert.Equal("City", listed.GetProperty("fieldName").GetString());
        Assert.False(listed.GetProperty("isActive").GetBoolean());

        await Ok(HttpMethod.Delete, $"AssignmentRules/v1/{Id(rule)}", null);
        await Ok(HttpMethod.Delete, $"Queues/v1/{queueId}", null);
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Queue>().AnyAsync(q => q.Id == queueId)));
    }

    [Fact]
    public async Task A_case_waits_in_a_queue_that_takes_cases_and_the_queue_cannot_go_while_it_holds_one()
    {
        var caseQueue = Id(await Ok(HttpMethod.Post, "Queues/v1", new { name = $"P4 Cases {_run}", isActive = true, supportedObjects = new[] { "case" } }));
        var leadQueue = Id(await Ok(HttpMethod.Post, "Queues/v1", new { name = $"P4 Leads {_run}", isActive = true, supportedObjects = new[] { "lead" } }));

        var created = await Ok(HttpMethod.Post, "Cases/v1", new { subject = $"P4 queued {_run}", priority = "Low", status = "New", queueId = caseQueue });
        var caseId = Id(created);
        Assert.Equal($"P4 Cases {_run}", created.GetProperty("queueName").GetString());
        Assert.Equal(caseQueue, await _api.WithDb(db => db.Set<CRM.Models.Case>().Where(c => c.Id == caseId).Select(c => c.QueueId).SingleAsync()));
        Assert.Single(Items(await Ok(HttpMethod.Post, "Cases/v1/page", new { pageIndex = 1, pageSize = 6, filters = new { QueueId = F(caseQueue) } })));

        // A queue that does not take cases is refused, with the reason; the case stays where it was.
        using (var wrong = await Send(HttpMethod.Put, "Cases/v1", new { id = caseId, queueId = leadQueue }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
            Assert.Contains("does not take cases", await wrong.Content.ReadAsStringAsync());
        }
        using (var busy = await Send(HttpMethod.Delete, $"Queues/v1/{caseQueue}", null))
        {
            Assert.Equal(HttpStatusCode.BadRequest, busy.StatusCode);
            Assert.Contains("Cases still wait in this queue", await busy.Content.ReadAsStringAsync());
        }

        // An edit without queueId keeps the queue; "" takes the case out of it.
        var kept = await Ok(HttpMethod.Put, "Cases/v1", new { id = caseId, status = "Working" });
        Assert.Equal(caseQueue, kept.GetProperty("queueId").GetGuid());
        await Ok(HttpMethod.Put, "Cases/v1", new { id = caseId, queueId = "" });
        Assert.Null(await _api.WithDb(db => db.Set<CRM.Models.Case>().Where(c => c.Id == caseId).Select(c => c.QueueId).SingleAsync()));

        await Ok(HttpMethod.Delete, $"Queues/v1/{caseQueue}", null);
        await Ok(HttpMethod.Delete, $"Queues/v1/{leadQueue}", null);
    }

    [Fact]
    public async Task A_case_on_an_account_and_contact_gets_a_published_article_and_an_escalation()
    {
        var accountId = Id(await Ok(HttpMethod.Post, "Accounts/v1", new { name = $"P4 Account {_run}" }));
        var contactId = Id(await Ok(HttpMethod.Post, "Contacts/v1", new { accountId, firstName = "Mona", lastName = $"P4 {_run}", email = $"p4.{_run}@example.com" }));

        var created = await Ok(HttpMethod.Post, "Cases/v1", new { subject = $"P4 printer jam {_run}", priority = "High", status = "New", accountId, contactId, ownerId = CrmApiFactory.ManagerId });
        var caseId = Id(created);
        Assert.Equal($"P4 Account {_run}", created.GetProperty("accountDescription").GetString());
        Assert.Equal($"P4 {_run}", created.GetProperty("contactLastName").GetString());

        // An edit that leaves the owner out keeps it.
        await Ok(HttpMethod.Put, "Cases/v1", new { id = caseId, subject = $"P4 printer jam {_run}", priority = "High", status = "Working", origin = "" });
        var stored = await _api.WithDb(db => db.Set<CRM.Models.Case>().Where(c => c.Id == caseId).Select(c => new { c.Status, c.OwnerId }).SingleAsync());
        Assert.Equal("Working", stored.Status);
        Assert.Equal(CrmApiFactory.ManagerId, stored.OwnerId);
        Assert.Single(Items(await Ok(HttpMethod.Post, "Cases/v1/page", new { pageIndex = 1, pageSize = 6, filters = new { AccountId = F(accountId), Status = F("Closed", 6) } })));
        Assert.Single(Items(await Ok(HttpMethod.Post, "Cases/v1/GetAll", new { contactId })));

        var articleId = Id(await Ok(HttpMethod.Post, "KnowledgeArticles/v1", new { title = $"P4 Printer jams {_run}", body = "Open tray 2.", urlName = $"p4-{_run}", summary = "", publicationStatus = "Draft", isPublished = false, visibleInternal = true }));
        await Ok(HttpMethod.Put, "KnowledgeArticles/v1", new { id = articleId, title = $"P4 Printer jams {_run}", body = "Open tray 2.", urlName = $"p4-{_run}", summary = "", publicationStatus = "Published", validationStatus = "Validated", visibleInternal = true, visibleCustomer = true, owner = "", viewCount = 0, modifiedBy = "" });
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.KnowledgeArticle>().Where(a => a.Id == articleId).Select(a => a.IsPublished).SingleAsync()));
        Assert.Single(Items(await Ok(HttpMethod.Post, "KnowledgeArticles/v1/page", new { pageIndex = 1, pageSize = 6, filters = new { Id = F(articleId, 3) } })));

        var link = await Ok(HttpMethod.Post, "CaseArticles/v1", new { caseId, knowledgeArticleId = articleId });
        Assert.Equal($"P4 Printer jams {_run}", link.GetProperty("articleTitle").GetString());
        Assert.Single(Items(await Ok(HttpMethod.Post, "CaseArticles/v1/GetAll", new { caseId })));
        await Ok(HttpMethod.Delete, $"CaseArticles/v1/{Id(link)}", null);
        Assert.Empty(Items(await Ok(HttpMethod.Post, "CaseArticles/v1/GetAll", new { caseId })));

        await Ok(HttpMethod.Post, "CaseEscalations/v1", new { caseId, escalatedTo = CrmApiFactory.RepId, reason = "Waiting three days" });
        Assert.Single(Items(await Ok(HttpMethod.Post, "CaseEscalations/v1/GetAll", new { caseId })));
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.Case>().Where(c => c.Id == caseId).Select(c => c.IsEscalated).SingleAsync()));
    }
}
