using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// One record-visibility rule for every list and summary. A user sees the records owned (OwnerId) by themselves,
/// their reports and the department they manage; a CRM.Admin sees all; records without an owner (null: system/seed
/// rows created by "0") only an admin. Owners can be reassigned. Expected numbers come from the test database.
/// </summary>
public sealed class RecordVisibilityTests : IClassFixture<CrmApiFactory>
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private const string Manager = CrmApiFactory.ManagerId;
    private const string Rep = CrmApiFactory.RepId;

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public RecordVisibilityTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string ManagerToken => _api.Token(userId: Manager);
    private string RepToken => _api.Token(userId: Rep);
    private string AdminToken => _api.Token(userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

    [Fact]
    public async Task Seed_has_the_hierarchy_the_tests_rely_on()
    {
        var (repManager, managedDepartments, systemAccounts) = await _api.WithDb(async db => (
            await db.Set<CRM.UserManagement.Models.UserManagement>().Where(u => u.UserId == Rep).Select(u => u.ManagerUserId).SingleAsync(),
            await db.Set<CRM.Department.Models.Department>().CountAsync(d => d.ManagerUserId == Guid.Parse(Manager)),
            await db.Set<CRM.Models.Account>().CountAsync(a => a.CreatedBy == "0")));

        Assert.Equal(Manager, repManager);   // the rep reports to the manager
        Assert.Equal(0, managedDepartments); // no department in play: the team is manager + rep
        Assert.True(systemAccounts > 0);     // CRMSeeder's sample rows, created by the system user "0"
    }

    [Fact]
    public async Task Backfill_gives_every_record_its_creator_as_owner_and_system_rows_none()
    {
        var mismatches = await _api.WithDb(async db =>
            await db.Set<CRM.Models.Account>().CountAsync(a => a.CreatedBy == "0" ? a.OwnerId != null : a.OwnerId == null)
            + await db.Set<CRM.Models.Contact>().CountAsync(c => c.CreatedBy == "0" ? c.OwnerId != null : c.OwnerId == null)
            + await db.Set<CRM.Models.Lead>().CountAsync(l => l.CreatedBy == "0" ? l.OwnerId != null : l.OwnerId == null)
            + await db.Set<CRM.Models.Opportunity>().CountAsync(o => o.CreatedBy == "0" ? o.OwnerId != null : o.OwnerId == null));

        Assert.Equal(0, mismatches);
    }

    [Fact]
    public async Task New_records_get_their_creator_as_owner_and_never_0()
    {
        var mine = Guid.NewGuid();
        var system = Guid.NewGuid();
        var given = Guid.NewGuid();
        var owners = await _api.WithDb(async db =>
        {
            db.AddRange(
                new CRM.Models.Contact(null, null, null, "owner-test mine", null, null, null, null, null, null) { Id = mine, CreatedBy = Rep },
                new CRM.Models.Contact(null, null, null, "owner-test system", null, null, null, null, null, null) { Id = system, CreatedBy = "0" },
                new CRM.Models.Contact(null, null, null, "owner-test given", null, null, null, null, null, null) { Id = given, CreatedBy = Rep, OwnerId = Manager });
            await db.SaveChangesAsync();
            var ids = new[] { mine, system, given };
            var result = await db.Set<CRM.Models.Contact>().Where(c => ids.Contains(c.Id)).ToDictionaryAsync(c => c.Id, c => c.OwnerId);
            db.RemoveRange(db.Set<CRM.Models.Contact>().Where(c => ids.Contains(c.Id)));
            await db.SaveChangesAsync();
            return result;
        });

        Assert.Equal(Rep, owners[mine]);
        Assert.Null(owners[system]);
        Assert.Equal(Manager, owners[given]); // an owner set by the handler is kept
    }

    // ---- reassignment ----

    [Fact]
    public async Task Manager_hands_a_lead_to_their_rep_and_the_rep_then_sees_it()
    {
        var leadId = await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.OwnerId == Manager).Select(l => l.Id).FirstAsync());
        var repBefore = await PageTotal("Leads", RepToken);
        try
        {
            using var response = await Reassign("Leads", leadId, Rep, ManagerToken);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            Assert.Equal(Manager, json.RootElement.GetProperty("previousOwnerId").GetString());
            Assert.Equal(Rep, json.RootElement.GetProperty("ownerId").GetString());

            Assert.Equal(Rep, await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.Id == leadId).Select(l => l.OwnerId).SingleAsync()));
            Assert.Equal(repBefore + 1, await PageTotal("Leads", RepToken));
            // Ownership, not authorship: the lead was still created by the manager.
            Assert.Equal(Manager, await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.Id == leadId).Select(l => l.CreatedBy).SingleAsync()));
        }
        finally
        {
            using var back = await Reassign("Leads", leadId, Manager, ManagerToken); // the rep is in the manager's team
            Assert.Equal(HttpStatusCode.OK, back.StatusCode);
        }
        Assert.Equal(repBefore, await PageTotal("Leads", RepToken));
    }

    [Fact]
    public async Task A_rep_cannot_hand_records_outside_their_team_or_touch_records_they_cannot_see()
    {
        var repLead = await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.OwnerId == Rep).Select(l => l.Id).FirstAsync());
        var managerLead = await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.OwnerId == Manager).Select(l => l.Id).FirstAsync());

        using (var upward = await Reassign("Leads", repLead, Manager, RepToken))
        {
            Assert.Equal(HttpStatusCode.Forbidden, upward.StatusCode); // the manager is not in the rep's team
        }
        using (var hidden = await Reassign("Leads", managerLead, Rep, RepToken))
        {
            Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode); // not visible to the rep, so not revealed
        }
        Assert.Equal(Rep, await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.Id == repLead).Select(l => l.OwnerId).SingleAsync()));
        Assert.Equal(Manager, await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.Id == managerLead).Select(l => l.OwnerId).SingleAsync()));
    }

    [Fact]
    public async Task Only_an_admin_can_give_a_system_record_an_owner()
    {
        var accountId = await _api.WithDb(db => db.Set<CRM.Models.Account>().Where(a => a.OwnerId == null && a.ErpId == null).Select(a => a.Id).FirstAsync());
        var repBefore = await PageTotal("Accounts", RepToken);
        try
        {
            using (var manager = await Reassign("Accounts", accountId, Rep, ManagerToken))
            {
                Assert.Equal(HttpStatusCode.NotFound, manager.StatusCode);
            }
            using (var admin = await Reassign("Accounts", accountId, Rep, AdminToken))
            {
                Assert.Equal(HttpStatusCode.OK, admin.StatusCode);
            }
            Assert.Equal(repBefore + 1, await PageTotal("Accounts", RepToken));
        }
        finally
        {
            // There is no "unassign" call: put the seed row back as it was.
            await _api.WithDb(async db =>
            {
                var account = await db.Set<CRM.Models.Account>().SingleAsync(a => a.Id == accountId);
                account.OwnerId = null;
                return await db.SaveChangesAsync();
            });
        }
        Assert.Equal(repBefore, await PageTotal("Accounts", RepToken));
    }

    [Fact]
    public async Task Reassignment_rejects_bad_owners_and_unknown_records()
    {
        var leadId = await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.OwnerId == Manager).Select(l => l.Id).FirstAsync());

        foreach (var owner in new[] { "0", "", "00000000-0000-0000-0000-000000000000" })
        {
            using var response = await Reassign("Leads", leadId, owner, AdminToken);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
        using (var stranger = await Reassign("Leads", leadId, Guid.NewGuid().ToString(), AdminToken))
        {
            Assert.Equal(HttpStatusCode.BadRequest, stranger.StatusCode); // not a user of this tenant
        }
        using (var missing = await Reassign("Leads", Guid.NewGuid(), Rep, AdminToken))
        {
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        }
        using (var unowned = await Send(HttpMethod.Put, $"Quotes/v1/{leadId}/owner", AdminToken, $$"""{"ownerId":"{{Rep}}"}"""))
        {
            Assert.Equal(HttpStatusCode.NotFound, unowned.StatusCode); // only owned entity types have the route
        }
        Assert.Equal(Manager, await _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.Id == leadId).Select(l => l.OwnerId).SingleAsync()));
    }

    [Theory]
    [InlineData("Accounts")]
    [InlineData("Contacts")]
    [InlineData("Leads")]
    [InlineData("Opportunitys")]
    public async Task Each_user_sees_their_team_and_only_admins_see_everything(string entity)
    {
        var (managerTeam, repOwn, all) = await _api.WithDb(db => CountsAsync(db, entity));

        Assert.Equal(managerTeam, await PageTotal(entity, ManagerToken));
        Assert.Equal(repOwn, await PageTotal(entity, RepToken));
        Assert.Equal(all, await PageTotal(entity, AdminToken));
        Assert.True(repOwn < managerTeam && managerTeam <= all);
    }

    [Theory]
    [InlineData("Accounts")]
    [InlineData("Leads")]
    public async Task System_owned_records_are_seen_by_admins_only(string entity)
    {
        var (managerTeam, _, all) = await _api.WithDb(db => CountsAsync(db, entity));
        var systemOwned = await _api.WithDb(db => entity == "Accounts"
            ? db.Set<CRM.Models.Account>().CountAsync(a => a.OwnerId == null)
            : db.Set<CRM.Models.Lead>().CountAsync(l => l.OwnerId == null));

        Assert.True(systemOwned > 0);
        Assert.Equal(all - systemOwned, managerTeam);
        Assert.Equal(all, await PageTotal(entity, AdminToken));
    }

    [Fact]
    public async Task A_staff_user_without_a_profile_or_records_sees_nothing()
    {
        var stranger = _api.Token(userId: Guid.NewGuid().ToString());
        foreach (var entity in new[] { "Accounts", "Contacts", "Leads", "Opportunitys" })
        {
            Assert.Equal(0, await PageTotal(entity, stranger));
        }
    }

    [Fact]
    public async Task Accounts_all_follows_the_same_rule()
    {
        var (managerTeam, repOwn, _) = await _api.WithDb(db => CountsAsync(db, "Accounts"));

        Assert.Equal(managerTeam, await ItemCount("Accounts/v1/all", ManagerToken, """{"grpcReq":{}}"""));
        Assert.Equal(repOwn, await ItemCount("Accounts/v1/all", RepToken, """{"grpcReq":{}}"""));
    }

    [Fact]
    public async Task Dashboard_summary_counts_the_same_opportunities_as_the_list()
    {
        var (managerTeam, repOwn, _) = await _api.WithDb(db => CountsAsync(db, "Opportunitys"));

        Assert.Equal(managerTeam, await SummaryNumber("opportunityCount", ManagerToken));
        Assert.Equal(repOwn, await SummaryNumber("opportunityCount", RepToken));
    }

    [Fact]
    public async Task Dashboard_totals_are_no_longer_the_whole_tenant()
    {
        var (managerTeam, repOwn, all) = await _api.WithDb(db => CountsAsync(db, "Leads"));

        Assert.Equal(repOwn, await DashboardTotal("totalLeads", RepToken));
        Assert.Equal(managerTeam, await DashboardTotal("totalLeads", ManagerToken));
        Assert.Equal(all, await DashboardTotal("totalLeads", AdminToken));
    }

    // ---- list views ----

    [Fact]
    public async Task List_view_belongs_to_its_creator_and_only_they_or_an_admin_change_it()
    {
        var id = await CreateView(RepToken, $"rep-view-{Guid.NewGuid():N}", "OnlyMe");
        var owner = await _api.WithDb(db => db.Set<CRM.Models.ListView>().Where(v => v.Id == id).Select(v => v.OwnerId).SingleAsync());
        Assert.Equal(Rep, owner);

        // The manager sees neither the private view nor may change it, even though the rep reports to them.
        Assert.DoesNotContain(id.ToString(), await ListViews(ManagerToken));
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Put, "ListViews/v1/", ManagerToken,
            $$"""{"id":"{{id}}","name":"renamed","visibility":"OnlyMe"}""")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Delete, $"ListViews/v1/{id}", ManagerToken)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Put, "ListViews/v1/", RepToken,
            $$"""{"id":"{{id}}","name":"renamed by owner","visibility":"AllUsers"}""")).StatusCode);
        Assert.Contains(id.ToString(), await ListViews(ManagerToken)); // shared now
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Delete, $"ListViews/v1/{id}", AdminToken)).StatusCode);
    }

    [Fact]
    public async Task Legacy_view_owned_by_0_is_hidden_and_only_an_admin_can_change_it_without_a_500()
    {
        var id = Guid.NewGuid();
        await _api.WithDb(async db =>
        {
            db.Add(new CRM.Models.ListView($"legacy-{id:N}", "lead", "OnlyMe", "0", null) { Id = id });
            return await db.SaveChangesAsync();
        });

        Assert.DoesNotContain(id.ToString(), await ListViews(ManagerToken));
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Put, "ListViews/v1/", ManagerToken,
            $$"""{"id":"{{id}}","name":"mine now","visibility":"OnlyMe"}""")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(HttpMethod.Delete, $"ListViews/v1/{id}", ManagerToken)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Delete, $"ListViews/v1/{id}", AdminToken)).StatusCode);
    }

    // ---- helpers ----

    /// <summary>Expected counts straight from the database: the manager's team (manager + rep), the rep's own, all.</summary>
    private static async Task<(int ManagerTeam, int RepOwn, int All)> CountsAsync(CRM.Data.ApplicationDbContext db, string entity)
    {
        var team = new[] { Manager, Rep };
        return entity switch
        {
            "Accounts" => (await db.Set<CRM.Models.Account>().CountAsync(a => team.Contains(a.OwnerId) || a.ErpId != null),
                await db.Set<CRM.Models.Account>().CountAsync(a => a.OwnerId == Rep || a.ErpId != null),
                await db.Set<CRM.Models.Account>().CountAsync()),
            "Contacts" => (await db.Set<CRM.Models.Contact>().CountAsync(c => team.Contains(c.OwnerId) || c.ErpId != null),
                await db.Set<CRM.Models.Contact>().CountAsync(c => c.OwnerId == Rep || c.ErpId != null),
                await db.Set<CRM.Models.Contact>().CountAsync()),
            "Leads" => (await db.Set<CRM.Models.Lead>().CountAsync(l => team.Contains(l.OwnerId)),
                await db.Set<CRM.Models.Lead>().CountAsync(l => l.OwnerId == Rep),
                await db.Set<CRM.Models.Lead>().CountAsync()),
            "Opportunitys" => (await db.Set<CRM.Models.Opportunity>().CountAsync(o => team.Contains(o.OwnerId)),
                await db.Set<CRM.Models.Opportunity>().CountAsync(o => o.OwnerId == Rep),
                await db.Set<CRM.Models.Opportunity>().CountAsync()),
            _ => throw new ArgumentOutOfRangeException(nameof(entity)),
        };
    }

    private async Task<int> PageTotal(string entity, string token)
    {
        using var response = await Send(HttpMethod.Post, $"{entity}/v1/page", token, """{"pageIndex":1,"pageSize":10}""");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return body.RootElement.GetProperty("pageInfo").GetProperty("totalItems").GetInt32();
    }

    private async Task<int> ItemCount(string path, string token, string body)
    {
        using var response = await Send(HttpMethod.Post, path, token, body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("items").GetArrayLength();
    }

    private async Task<int> SummaryNumber(string field, string token)
    {
        using var response = await Send(HttpMethod.Post, "Dashboard/v1/GetSummary", token, "{}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty(field).GetInt32();
    }

    private async Task<int> DashboardTotal(string field, string token)
    {
        using var response = await Send(HttpMethod.Get, "Dashboard/v1", token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("summary").GetProperty(field).GetInt32();
    }

    private async Task<Guid> CreateView(string token, string name, string visibility)
    {
        using var response = await Send(HttpMethod.Post, "ListViews/v1/", token,
            $$"""{"name":"{{name}}","entityType":"lead","visibility":"{{visibility}}"}""");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.GetProperty("id").GetGuid();
    }

    private async Task<string> ListViews(string token)
    {
        using var response = await Send(HttpMethod.Post, "ListViews/v1/GetAll", token, """{"entityType":"lead"}""");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadAsStringAsync();
    }

    private Task<HttpResponseMessage> Reassign(string entity, Guid id, string ownerId, string token) =>
        Send(HttpMethod.Put, $"{entity}/v1/{id}/owner", token, $$"""{"ownerId":"{{ownerId}}"}""");

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, string token, string? body = null)
    {
        using var request = new HttpRequestMessage(method, $"/api/{Tenant}/CRM/{path}");
        if (body is not null)
        {
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        }
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await _client.SendAsync(request);
    }
}
