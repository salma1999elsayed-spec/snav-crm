using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// UI audit, phase 2: the record panels (notes, files, history, emails, labels, task comments), the workspace users
/// directory, campaigns with their members, SetActive, the activity page and roles answer on their standard REST
/// routes from the existing handlers, and what they write is in the database.
/// </summary>
public sealed class StandardRoutesPhase2Tests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public StandardRoutesPhase2Tests(CrmApiFactory api)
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

    private static async Task<JsonElement> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();

    private static JsonElement[] Rows(JsonElement body)
    {
        if (body.ValueKind == JsonValueKind.Array) return body.EnumerateArray().ToArray();
        if (body.TryGetProperty("items", out var items)) return items.EnumerateArray().ToArray();
        if (body.TryGetProperty("data", out var data)) return Rows(data);
        return Array.Empty<JsonElement>();
    }

    private static Guid IdOf(JsonElement body) =>
        (body.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object ? data : body).GetProperty("id").GetGuid();

    private Task<Guid> AnyLead() => _api.WithDb(db => db.Set<CRM.Models.Lead>().Select(l => l.Id).FirstAsync());

    [Fact]
    public async Task The_users_directory_lists_the_workspace_staff_by_name_without_portal_customers()
    {
        using var response = await Send(HttpMethod.Post, "Users/v1/all", new { });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var rows = Rows(await Json(response));
        Assert.Contains(rows, r => r.GetProperty("id").GetString() == CrmApiFactory.ManagerId);
        Assert.Contains(rows, r => r.GetProperty("id").GetString() == CrmApiFactory.RepId);
        Assert.All(rows, r => Assert.False(string.IsNullOrWhiteSpace(r.GetProperty("name").GetString())));
        Assert.DoesNotContain(rows, r => (r.GetProperty("email").GetString() ?? "").Contains("portal", StringComparison.OrdinalIgnoreCase));
        var names = rows.Select(r => r.GetProperty("name").GetString()!).ToList();
        Assert.Equal(names.OrderBy(n => n, StringComparer.CurrentCultureIgnoreCase), names);
    }

    [Fact]
    public async Task A_note_is_written_listed_edited_and_deleted_on_its_record()
    {
        var leadId = await AnyLead();
        using var created = await Send(HttpMethod.Post, "Notes/v1", new { title = "Phase 2", body = "first", leadId });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var id = IdOf(await Json(created));

        using (var list = await Send(HttpMethod.Post, "Notes/v1/GetAll", new { leadId }))
        {
            Assert.Contains(Rows(await Json(list)), r => r.GetProperty("id").GetGuid() == id);
        }
        using (var edited = await Send(HttpMethod.Put, "Notes/v1", new { id, title = "Phase 2 edited", body = "second" }))
        {
            Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        }
        Assert.Equal("second", await _api.WithDb(db => db.Set<CRM.Models.Note>().Where(n => n.Id == id).Select(n => n.Body).SingleAsync()));

        using (var noRecord = await Send(HttpMethod.Post, "Notes/v1", new { title = "Orphan", body = "x" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, noRecord.StatusCode);
        }
        using (var deleted = await Send(HttpMethod.Delete, $"Notes/v1/{id}", null))
        {
            Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        }
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Note>().AnyAsync(n => n.Id == id)));
    }

    [Fact]
    public async Task A_file_is_uploaded_as_a_data_url_kept_on_the_server_downloaded_and_deleted()
    {
        var leadId = await AnyLead();
        var bytes = Encoding.UTF8.GetBytes("%PDF-1.4 phase 2");
        using var created = await Send(HttpMethod.Post, "Attachments/v1", new
        {
            fileName = "downloaded_document.pdf",
            fileUrl = "data:application/pdf;base64," + Convert.ToBase64String(bytes),
            fileSize = bytes.Length,
            contentType = "application/pdf",
            description = "",
            leadId,
        });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var id = IdOf(await Json(created));
        Assert.Equal(bytes, await _api.WithDb(db => db.Set<CRM.Models.Attachment>().Where(a => a.Id == id).Select(a => a.Content).SingleAsync()));

        using (var list = await Send(HttpMethod.Post, "Attachments/v1/all", new { leadId }))
        {
            Assert.Contains(Rows(await Json(list)), r => r.GetProperty("id").GetGuid() == id && r.GetProperty("fileName").GetString() == "downloaded_document.pdf");
        }
        using (var content = await Send(HttpMethod.Post, "Attachments/v1/GetContent", new { id }))
        {
            Assert.Equal(HttpStatusCode.OK, content.StatusCode);
            Assert.Equal(bytes, Convert.FromBase64String((await Json(content)).GetProperty("content").GetString()!));
        }
        using (var malformed = await Send(HttpMethod.Post, "Attachments/v1", new { fileName = "bad.pdf", fileUrl = "data:application/pdf;base64,@@@", leadId }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, malformed.StatusCode);
        }
        using (var deleted = await Send(HttpMethod.Delete, $"Attachments/v1/{id}", null))
        {
            Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        }
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Attachment>().AnyAsync(a => a.Id == id)));
    }

    [Fact]
    public async Task A_campaign_is_created_edited_and_takes_a_lead_whose_status_rolls_up()
    {
        var leadId = await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => !l.IsConverted).Select(l => l.Id).FirstAsync());
        var name = $"Phase 2 {Guid.NewGuid():N}"[..20];
        using var created = await Send(HttpMethod.Post, "Campaigns/v1", new { name, campaignType = "Email", status = "Planned", parentCampaignId = "", budgetedCost = 100m, isActive = true });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var id = IdOf(await Json(created));

        using (var page = await Send(HttpMethod.Post, "Campaigns/v1/page", new { pageIndex = 1, pageSize = 10, search = name }))
        {
            Assert.Contains(Rows(await Json(page)), r => r.GetProperty("id").GetGuid() == id);
        }
        using (var edited = await Send(HttpMethod.Put, "Campaigns/v1", new { id, name, campaignType = "Email", status = "In Progress", parentCampaignId = Guid.Empty.ToString(), isActive = true }))
        {
            Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        }
        using var member = await Send(HttpMethod.Post, "CampaignMembers/v1", new { campaignId = id, leadId, contactId = "", status = "Sent" });
        Assert.Equal(HttpStatusCode.OK, member.StatusCode);
        var memberId = IdOf(await Json(member));
        using (var again = await Send(HttpMethod.Post, "CampaignMembers/v1", new { campaignId = id, leadId, contactId = "", status = "Sent" }))
        {
            Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        }
        using (var status = await Send(HttpMethod.Put, "CampaignMembers/v1", new { id = memberId, status = "Responded" }))
        {
            Assert.Equal(HttpStatusCode.OK, status.StatusCode);
        }
        using (var members = await Send(HttpMethod.Post, "CampaignMembers/v1/page", new { pageIndex = 1, pageSize = 50, filters = new { CampaignId = new { value = id.ToString(), conOp = 0 } } }))
        {
            Assert.Single(Rows(await Json(members)));
        }
        using (var read = await Send(HttpMethod.Get, $"Campaigns/v1/{id}", null))
        {
            var campaign = await Json(read);
            Assert.Equal("In Progress", campaign.GetProperty("status").GetString());
            Assert.Equal(1, campaign.GetProperty("numberOfLeads").GetInt32());
            Assert.Equal(1, campaign.GetProperty("numberOfResponses").GetInt32());
        }
        using (var removed = await Send(HttpMethod.Delete, $"CampaignMembers/v1/{memberId}", null)) { Assert.Equal(HttpStatusCode.OK, removed.StatusCode); }
        using (var deleted = await Send(HttpMethod.Delete, $"Campaigns/v1/{id}", null)) { Assert.Equal(HttpStatusCode.OK, deleted.StatusCode); }
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Campaign>().AnyAsync(c => c.Id == id)));
    }

    [Fact]
    public async Task A_call_logged_with_blank_ids_is_saved_and_assigned_to_the_picked_user()
    {
        var leadId = await AnyLead();
        var description = $"Phase 2 call {Guid.NewGuid():N}"[..30];
        using var response = await Send(HttpMethod.Post, "Tasks/v1", new
        {
            code = "", description, arabicDescription = "", assignedTo = CrmApiFactory.RepId, taskPriorityId = "", activityId = "",
            attachedFile = "", attachedFileName = "", leadId, contactId = "", accountId = "", opportunityId = "", caseId = "",
            status = "Completed", callDisposition = "Connected",
        });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(CrmApiFactory.RepId, await _api.WithDb(db => db.Set<CRM.Models.Task>().Where(t => t.Description == description).Select(t => t.AssignedTo).SingleAsync()));
    }

    [Fact]
    public async Task Deleting_a_record_that_others_still_point_at_is_a_409_that_names_them()
    {
        using var created = await Send(HttpMethod.Post, "Leads/v1", new { firstName = "Linked", lastName = "Lead " + Guid.NewGuid().ToString("N")[..8], company = "Phase 2" });
        var newLead = IdOf(await Json(created));
        using (var mail = await Send(HttpMethod.Post, "EmailMessages/v1", new { subject = "Kept", body = "", toAddress = "x@example.com", ccAddress = "", leadId = newLead.ToString(), contactId = "", accountId = "", opportunityId = "", parentTaskId = "" }))
        {
            Assert.Equal(HttpStatusCode.OK, mail.StatusCode);
        }
        using var refused = await Send(HttpMethod.Delete, $"Leads/v1/{newLead}", null);
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Contains("email message", await refused.Content.ReadAsStringAsync());
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.Lead>().AnyAsync(l => l.Id == newLead)));
    }

    [Fact]
    public async Task Labels_task_comments_history_activity_page_and_roles_answer_on_their_routes()
    {
        var leadId = await AnyLead();
        using var label = await Send(HttpMethod.Post, "Labels/v1", new { name = $"P2 {Guid.NewGuid():N}"[..12], color = "#0176d3", isActive = true });
        Assert.Equal(HttpStatusCode.OK, label.StatusCode);
        var labelId = IdOf(await Json(label));
        using var assigned = await Send(HttpMethod.Post, "LabelAssignments/v1", new { labelId, leadId });
        Assert.Equal(HttpStatusCode.OK, assigned.StatusCode);
        using (var page = await Send(HttpMethod.Post, "LabelAssignments/v1/page", new { pageIndex = 1, pageSize = 50, filters = new { LeadId = new { value = leadId.ToString(), conOp = 0 } } }))
        {
            Assert.Contains(Rows(await Json(page)), r => r.GetProperty("labelId").GetGuid() == labelId);
        }
        using (var off = await Send(HttpMethod.Delete, $"LabelAssignments/v1/{IdOf(await Json(assigned))}", null)) { Assert.Equal(HttpStatusCode.OK, off.StatusCode); }
        using (var gone = await Send(HttpMethod.Delete, $"Labels/v1/{labelId}", null)) { Assert.Equal(HttpStatusCode.OK, gone.StatusCode); }

        var taskId = await _api.WithDb(db => db.Set<CRM.Models.Task>().Select(t => t.Id).FirstAsync());
        using (var comment = await Send(HttpMethod.Post, "TaskComments/v1", new { taskId, comment = "Phase 2 comment" })) { Assert.Equal(HttpStatusCode.OK, comment.StatusCode); }
        using (var comments = await Send(HttpMethod.Post, "TaskComments/v1/all", new { taskId }))
        {
            Assert.Contains(Rows(await Json(comments)), r => r.GetProperty("comment").GetString() == "Phase 2 comment");
        }

        using (var history = await Send(HttpMethod.Post, "RecordHistories/v1/GetAll", new { entityName = "Lead", recordId = leadId })) { Assert.Equal(HttpStatusCode.OK, history.StatusCode); }
        using (var activities = await Send(HttpMethod.Post, "Tasks/v1/GetActivityPage", new { pageIndex = 1, pageSize = 10 })) { Assert.Equal(HttpStatusCode.OK, activities.StatusCode); }
        using (var roles = await Send(HttpMethod.Post, "Roles/v1/all", new { })) { Assert.Equal(HttpStatusCode.OK, roles.StatusCode); }
    }

    [Fact]
    public async Task An_account_and_a_contact_are_deactivated_and_reactivated_with_SetActive()
    {
        using var account = await Send(HttpMethod.Post, "Accounts/v1", new { name = $"P2 SetActive {Guid.NewGuid():N}"[..24] });
        var accountId = IdOf(await Json(account));
        using (var off = await Send(HttpMethod.Post, "Accounts/v1/SetActive", new { id = accountId, active = false, reason = "Phase 2" }))
        {
            Assert.Equal(HttpStatusCode.OK, off.StatusCode);
        }
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.Id == accountId).Select(a => a.IsActive).SingleAsync()));
        using (var on = await Send(HttpMethod.Post, "Accounts/v1/SetActive", new { id = accountId, active = true })) { Assert.Equal(HttpStatusCode.OK, on.StatusCode); }
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.Id == accountId).Select(a => a.IsActive).SingleAsync()));

        using (var names = await Send(HttpMethod.Post, "Accounts/v1/lookup/getallbyids", new { ids = new[] { accountId.ToString() } }))
        {
            Assert.Single(Rows(await Json(names)));
        }

        using var contact = await Send(HttpMethod.Post, "Contacts/v1", new { firstName = "P2", lastName = "SetActive", accountId, email = $"p2.{Guid.NewGuid():N}@example.com" });
        Assert.Equal(HttpStatusCode.OK, contact.StatusCode);
        var contactId = IdOf(await Json(contact));
        using (var left = await Send(HttpMethod.Post, "Contacts/v1/SetActive", new { id = contactId, active = false, reason = "Left Company", leftCompany = true }))
        {
            Assert.Equal(HttpStatusCode.OK, left.StatusCode);
        }
        Assert.NotEqual("Active", await _api.WithDb(db => db.Set<CRM.Models.Contact>().Where(c => c.Id == contactId).Select(c => c.Status).SingleAsync()));
    }
}
