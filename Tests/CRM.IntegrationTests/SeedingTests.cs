using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Batch 8: seeded rows get deterministic per-tenant ids instead of fixed ones, so any tenant can be seeded (and
/// re-seeded) in the same database. The second tenant (OtherTenant) is seeded here directly; it is not a configured
/// tenant, so the API does not serve it. Its seeded rows stay in MyCrmTest (re-seeding is a no-op).
/// </summary>
public sealed class SeedingTests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Other = CrmApiFactory.OtherTenant;
    private const string LegacyOpenId = "7887912a-d510-4c1b-8996-77c2f1cb7e2f";
    private const string HrLinkParameterId = "059f5ee0-f875-4bd8-a279-fd66c7083d10";
    private const string HrLinkParameterName = "IsLinkedWithSNavCompany";

    private readonly CrmApiFactory _api;

    public SeedingTests(CrmApiFactory api) => _api = api;

    [Fact]
    public void Seed_ids_are_stable_per_tenant_and_differ_between_tenants()
    {
        var open = SeedIds.For(Dev, "OpportunityState", "Open");

        Assert.Equal(open, SeedIds.For(Dev.ToUpperInvariant(), "OpportunityState", " open ")); // case and spaces don't matter
        Assert.NotEqual(open, SeedIds.For(Other, "OpportunityState", "Open"));
        Assert.NotEqual(open, SeedIds.For(Dev, "LeadState", "Open"));
        var text = open.ToString();
        Assert.Equal('5', text[14]);                     // RFC 4122 version 5 (name-based)
        Assert.Contains(text[19], "89ab");               // RFC 4122 variant
    }

    [Fact]
    public async Task A_second_tenant_can_be_seeded_and_reseeding_changes_nothing()
    {
        await SeedAsync(Other);
        var first = await _api.WithDb(Other, CountsAsync);
        await SeedAsync(Other);
        var second = await _api.WithDb(Other, CountsAsync);

        Assert.Equal(first, second);
        Assert.All(first, c => Assert.True(c.Value > 0, $"{c.Key} has no rows in the second tenant"));
    }

    [Fact]
    public async Task The_second_tenants_rows_have_its_own_deterministic_ids()
    {
        await SeedAsync(Other);

        var states = await _api.WithDb(Other, db => db.Set<CRM.OpportunityState.Models.OpportunityState>()
            .ToDictionaryAsync(s => s.Name!, s => s.Id));
        Assert.Equal(new[] { "Approved", "Open", "Pending Approval", "Rejected" }, states.Keys.OrderBy(k => k).ToArray());
        Assert.All(states, s => Assert.Equal(SeedIds.For(Other, "OpportunityState", s.Key), s.Value));
        Assert.NotEqual(Guid.Parse(LegacyOpenId), states["Open"]);

        var accountTypes = await _api.WithDb(Other, db => db.Set<CRM.Models.AccountType>().ToListAsync());
        Assert.All(accountTypes, t => Assert.Equal(SeedIds.For(Other, "AccountType", $"{t.Code}|{t.Description}"), t.Id));

        var parameter = await _api.WithDb(Other, db => db.Set<CRM.ModuleParameters.Models.ModuleParameter>()
            .SingleAsync(p => p.Name == HrLinkParameterName));
        Assert.Equal(SeedIds.For(Other, "ModuleParameter", HrLinkParameterName), parameter.Id);
    }

    [Fact]
    public async Task Each_tenant_has_exactly_one_of_each_approval_state()
    {
        await SeedAsync(Other);
        foreach (var tenant in new[] { Dev, Other })
        {
            var names = await _api.WithDb(tenant, db => db.Set<CRM.OpportunityState.Models.OpportunityState>().Select(s => s.Name).ToListAsync());
            Assert.Equal(new[] { "Approved", "Open", "Pending Approval", "Rejected" }, names.OrderBy(n => n).ToArray());
        }
    }

    [Fact]
    public async Task A_new_opportunity_without_a_state_starts_in_its_own_tenants_Open_state()
    {
        await SeedAsync(Other);
        foreach (var tenant in new[] { Dev, Other })
        {
            var (stateId, openId) = await _api.WithDb(tenant, async db =>
            {
                var opportunity = new CRM.Models.Opportunity { Id = Guid.NewGuid(), Name = "seed-test", CreatedBy = "0" };
                db.Add(opportunity);
                await db.SaveChangesAsync();
                var open = await db.Set<CRM.OpportunityState.Models.OpportunityState>().Where(s => s.Name == "Open").Select(s => s.Id).SingleAsync();
                var saved = await db.Set<CRM.Models.Opportunity>().Where(o => o.Id == opportunity.Id).Select(o => o.OpportunityStateId).SingleAsync();
                db.Remove(opportunity);
                await db.SaveChangesAsync();
                return (saved, open);
            });
            Assert.Equal(openId, stateId);
        }
    }

    [Fact]
    public async Task The_well_known_parameter_id_finds_each_tenants_own_row()
    {
        await SeedAsync(Other);
        foreach (var tenant in new[] { Dev, Other })
        {
            var found = await _api.WithDb(tenant, db => CRM.ModuleParameters.WellKnownModuleParameters
                .WithIdOrAlias(db.Set<CRM.ModuleParameters.Models.ModuleParameter>(), Guid.Parse(HrLinkParameterId))
                .Select(p => new { p.Name, p.TenantId }).SingleAsync());
            Assert.Equal(HrLinkParameterName, found.Name);
            Assert.Equal(tenant, found.TenantId);
        }

        // And through the API the web client calls (GET ModuleParameters/v1/{well-known id}).
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/{Dev}/CRM/ModuleParameters/v1/{HrLinkParameterId}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token());
        using var response = await _api.CreateClient().SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(HrLinkParameterName, json.RootElement.GetProperty("name").GetString());
    }

    // ---- helpers ----

    private Task SeedAsync(string tenantId) =>
        _api.WithDb(tenantId, async db =>
        {
            await new GNavCRM.Data.CRMSeeder(db).SeedAllAsync();
            return 0;
        });

    /// <summary>Row counts of the seeded tables for the tenant in scope.</summary>
    private static async Task<SortedDictionary<string, int>> CountsAsync(CRM.Data.ApplicationDbContext db) => new()
    {
        ["AccountType"] = await db.Set<CRM.Models.AccountType>().CountAsync(),
        ["ActivityType"] = await db.Set<CRM.Models.ActivityType>().CountAsync(),
        ["ActivityState"] = await db.Set<CRM.Models.ActivityState>().CountAsync(),
        ["ActivityPriority"] = await db.Set<CRM.Models.ActivityPriority>().CountAsync(),
        ["TaskPriority"] = await db.Set<CRM.Models.TaskPriority>().CountAsync(),
        ["OpportunityStage"] = await db.Set<CRM.Models.OpportunityStage>().CountAsync(),
        ["OpportunityState"] = await db.Set<CRM.OpportunityState.Models.OpportunityState>().CountAsync(),
        ["OpportunityType"] = await db.Set<CRM.Models.OpportunityType>().CountAsync(),
        ["Sector"] = await db.Set<CRM.Models.Sector>().CountAsync(),
        ["Industry"] = await db.Set<CRM.Models.Industry>().CountAsync(),
        ["AccountClassification"] = await db.Set<CRM.Models.AccountClassification>().CountAsync(),
        ["AccountLifecycleStatus"] = await db.Set<CRM.Models.AccountLifecycleStatus>().CountAsync(),
        ["Queue"] = await db.Set<CRM.Models.Queue>().CountAsync(),
        ["LeadSource"] = await db.Set<CRM.Models.LeadSource>().CountAsync(),
        ["LeadState"] = await db.Set<CRM.Models.LeadState>().CountAsync(),
        ["LeadType"] = await db.Set<CRM.Models.LeadType>().CountAsync(),
        ["ModuleParameter"] = await db.Set<CRM.ModuleParameters.Models.ModuleParameter>().CountAsync(),
        ["Account"] = await db.Set<CRM.Models.Account>().CountAsync(),
        ["Lead"] = await db.Set<CRM.Models.Lead>().CountAsync(),
        ["Contact"] = await db.Set<CRM.Models.Contact>().CountAsync(),
        ["Activity"] = await db.Set<CRM.Models.Activity>().CountAsync(),
    };
}
