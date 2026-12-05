using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Auth.ApiKeys;
using CRM.CustomFields;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>Fields a test marks as filled in (step 1 has no values table yet).</summary>
public sealed class FakeCustomFieldUsage : ICustomFieldUsage
{
    public static readonly ConcurrentDictionary<Guid, bool> InUse = new();

    public Task<bool> HasValuesAsync(Guid definitionId, CancellationToken cancellationToken) =>
        Task.FromResult(InUse.ContainsKey(definitionId));
}

/// <summary>The API with at most 3 active custom fields per record type, and field usage the tests decide.</summary>
public sealed class CrmApiCustomFieldsFactory : CrmApiFactory
{
    public const int MaxActive = 3;

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["CustomFields__MaxActivePerEntity"] = MaxActive.ToString(),
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.ConfigureTestServices(services => services.AddScoped<ICustomFieldUsage, FakeCustomFieldUsage>());
}

/// <summary>
/// Custom fields step 1: CRM.CustomFieldDefinition and api/{tenant}/CRM/CustomFieldDefinitions/v1. Test fields have
/// keys starting with "t_" and are removed again; leftovers of an interrupted run are cleared first.
/// </summary>
public sealed class CustomFieldDefinitionTests : IClassFixture<CrmApiCustomFieldsFactory>, IAsyncLifetime
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private const string Second = CrmApiFactory.SecondDevTenant;

    private readonly CrmApiCustomFieldsFactory _api;
    private readonly HttpClient _client;
    private readonly string _admin;
    private readonly string _adminId = Guid.NewGuid().ToString();

    public CustomFieldDefinitionTests(CrmApiCustomFieldsFactory api)
    {
        _api = api;
        _client = api.CreateClient();
        _admin = api.Token(userId: _adminId, roles: "CRM.Admin");
    }

    public Task InitializeAsync() => RemoveTestFields();

    public Task DisposeAsync() => RemoveTestFields();

    private async Task RemoveTestFields()
    {
        foreach (var tenant in new[] { Tenant, Second })
        {
            await _api.WithDb(tenant, async db =>
            {
                // Values first: a field with values cannot be deleted (foreign key).
                db.RemoveRange(await db.Set<CustomFieldValue>().Where(v => v.Key.StartsWith("t_")).ToListAsync());
                db.RemoveRange(await db.Set<CustomFieldDefinition>().Where(d => d.Key.StartsWith("t_")).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- access ----

    [Fact]
    public async Task Admins_manage_fields_staff_only_read_the_active_ones()
    {
        var staff = _api.Token();
        var portal = _api.Token(userType: "PortalCustomer", userId: Guid.NewGuid().ToString());
        var apiKey = await _api.WithServices(async sp =>
        {
            var (errors, created) = await sp.GetRequiredService<ApiKeyService>().CreateAsync(Tenant, CrmApiFactory.ManagerId,
                new CreateApiKeyRequest("custom fields test", new[] { "leads:create" }, null, null, null, null), default);
            Assert.Null(errors);
            return created!.Key;
        });
        var field = await Create(NewField("Account"));

        // Read the active fields: any staff user.
        using (var list = await Send(HttpMethod.Get, Url("?entityType=Account"), staff)) Assert.Equal(HttpStatusCode.OK, list.StatusCode);
        using (var inactive = await Send(HttpMethod.Get, Url("?includeInactive=true"), staff)) Assert.Equal(HttpStatusCode.Forbidden, inactive.StatusCode);
        using (var customer = await Send(HttpMethod.Get, Url(), portal)) Assert.Equal(HttpStatusCode.Forbidden, customer.StatusCode);
        using (var key = await Send(HttpMethod.Get, Url(), apiKey: apiKey)) Assert.Equal(HttpStatusCode.Forbidden, key.StatusCode);
        using (var anonymous = await Send(HttpMethod.Get, Url())) Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        // Everything else: admins only (an API key is no credential for the Admin policy: 401, as for ApiKeys/v1).
        var attempts = new (HttpMethod Method, string Url, object? Body)[]
        {
            (HttpMethod.Get, Url($"/{field.Id}"), null),
            (HttpMethod.Post, Url(), NewField("Account")),
            (HttpMethod.Put, Url($"/{field.Id}"), new { label = "Changed" }),
            (HttpMethod.Delete, Url($"/{field.Id}"), null),
        };
        foreach (var (method, url, body) in attempts)
        {
            using (var notAdmin = await Send(method, url, staff, body)) Assert.Equal(HttpStatusCode.Forbidden, notAdmin.StatusCode);
            using (var customer = await Send(method, url, portal, body)) Assert.Equal(HttpStatusCode.Forbidden, customer.StatusCode);
            using (var key = await Send(method, url, apiKey: apiKey, body: body)) Assert.Equal(HttpStatusCode.Unauthorized, key.StatusCode);
            using (var anonymous = await Send(method, url, body: body)) Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        using (var get = await Send(HttpMethod.Get, Url($"/{field.Id}"), _admin)) Assert.Equal(HttpStatusCode.OK, get.StatusCode);
        Assert.Equal("Account", (await Get(field.Id)).EntityType); // nothing above changed it
    }

    [Fact]
    public async Task Staff_get_the_active_fields_of_a_record_type_in_display_order()
    {
        var second = await Create(NewField("Contact", label: "B second", sortOrder: 20));
        var first = await Create(NewField("Contact", label: "A first", sortOrder: 10, type: "Picklist", options: new[] { " Gold ", "Silver" }));
        var hidden = await Create(NewField("Contact", label: "Inactive", isActive: false));
        var other = await Create(NewField("Lead"));

        var staffList = await List("?entityType=contact", _api.Token()); // any case
        var mine = staffList.Where(f => f.Key.StartsWith("t_")).ToList();
        Assert.Equal(new[] { first.Id, second.Id }, mine.Select(f => f.Id).ToArray());
        Assert.Equal(new[] { "Gold", "Silver" }, mine[0].Options); // trimmed
        Assert.Equal("Picklist", mine[0].Type);
        Assert.DoesNotContain(staffList, f => f.Id == hidden.Id || f.Id == other.Id);

        var all = await List("?entityType=Contact&includeInactive=true", _admin);
        Assert.Contains(all, f => f.Id == hidden.Id && !f.IsActive);

        using var bad = await Send(HttpMethod.Get, Url("?entityType=Invoice"), _api.Token());
        Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
    }

    // ---- create rules ----

    [Fact]
    public async Task Invalid_fields_are_refused_with_the_reason()
    {
        var cases = new (object Body, string Field)[]
        {
            (NewField("Account", key: "Upper"), "Key"),
            (NewField("Account", key: "a"), "Key"),
            (NewField("Account", key: "1abc"), "Key"),
            (NewField("Account", key: "t_" + new string('x', 49)), "Key"),
            (NewField("Account", key: "t_has-dash"), "Key"),
            (NewField("Account", label: "  "), "Label"),
            (NewField("Account", label: new string('L', 101)), "Label"),
            (NewField("Invoice"), "EntityType"),
            (NewField("Account", type: "Currency"), "Type"),
            (NewField("Account", type: "1"), "Type"),
            (NewField("Account", type: "Picklist"), "Options"),
            (NewField("Account", type: "Picklist", options: Array.Empty<string>()), "Options"),
            (NewField("Account", type: "Text", options: new[] { "A" }), "Options"),
            (NewField("Account", type: "Picklist", options: Enumerable.Range(0, 101).Select(i => $"o{i}").ToArray()), "Options"),
            (NewField("Account", type: "Picklist", options: new[] { "Gold", "gold" }), "Options"),
            (NewField("Account", type: "Picklist", options: new[] { "Gold", " " }), "Options"),
            (NewField("Account", type: "Picklist", options: new[] { new string('o', 101) }), "Options"),
            (NewField("Account", helpText: new string('h', 251)), "HelpText"),
            (NewField("Account", sortOrder: -1), "SortOrder"),
        };
        foreach (var (body, field) in cases)
        {
            using var response = await Send(HttpMethod.Post, Url(), _admin, body);
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == HttpStatusCode.BadRequest, $"{JsonSerializer.Serialize(body)} → {response.StatusCode} {text}");
            Assert.Contains($"\"{field}\"", text, StringComparison.OrdinalIgnoreCase);
        }
        Assert.Empty(await _api.WithDb(db => db.Set<CustomFieldDefinition>().Where(d => d.Key.StartsWith("t_")).ToListAsync()));
    }

    [Fact]
    public async Task A_key_is_unique_per_tenant_and_record_type_inactive_fields_included()
    {
        var key = NewKey();
        var field = await Create(NewField("Opportunity", key: key));
        await Update(field.Id, new { isActive = false });

        using (var again = await Send(HttpMethod.Post, Url(), _admin, NewField("Opportunity", key: key)))
        {
            Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
            Assert.Equal("KeyTaken", await Title(again));
        }
        await Create(NewField("Lead", key: key)); // another record type
        var secondAdmin = _api.Token(tenantId: Second, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        using (var otherTenant = await Send(HttpMethod.Post, Url(tenant: Second), secondAdmin, NewField("Opportunity", key: key)))
        {
            Assert.Equal(HttpStatusCode.Created, otherTenant.StatusCode); // another workspace
        }
    }

    // ---- update rules ----

    [Fact]
    public async Task An_update_changes_what_is_sent_but_never_the_key_type_or_record_type()
    {
        var field = await Create(NewField("Account", type: "Picklist", options: new[] { "Gold" }, helpText: "Tier"));

        var updated = await Update(field.Id, new { label = "  Tier level ", options = new[] { "Gold", "Silver " }, isRequired = true, sortOrder = 7,
            key = field.Key, type = "picklist", entityType = "Account" }); // the current values may be sent back
        Assert.Equal(("Tier level", true, 7, "Tier"), (updated.Label, updated.IsRequired, updated.SortOrder, updated.HelpText));
        Assert.Equal(new[] { "Gold", "Silver" }, updated.Options);
        Assert.NotNull(updated.LastModified);

        var cleared = await Update(field.Id, new { helpText = "" });
        Assert.Null(cleared.HelpText);
        Assert.Equal("Tier level", cleared.Label); // left out: unchanged

        foreach (var (body, error) in new (object, string)[]
        {
            (new { key = NewKey() }, "Key cannot be changed"),
            (new { type = "Text" }, "Type cannot be changed"),
            (new { entityType = "Lead" }, "EntityType cannot be changed"),
            (new { options = Array.Empty<string>() }, "needs at least one option"),
            (new { label = " " }, "Label cannot be empty"),
        })
        {
            using var response = await Send(HttpMethod.Put, Url($"/{field.Id}"), _admin, body);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Contains(error, await response.Content.ReadAsStringAsync());
        }

        var text = await Create(NewField("Account"));
        using (var options = await Send(HttpMethod.Put, Url($"/{text.Id}"), _admin, new { options = new[] { "A" } }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, options.StatusCode);
            Assert.Contains("Only a Picklist field has options", await options.Content.ReadAsStringAsync());
        }
        using (var missing = await Send(HttpMethod.Put, Url($"/{Guid.NewGuid()}"), _admin, new { label = "x" }))
        {
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        }
        var stored = await Get(field.Id);
        Assert.Equal((field.Key, "Picklist", "Account"), (stored.Key, stored.Type, stored.EntityType));
    }

    [Fact]
    public async Task Each_record_type_has_a_limit_of_active_fields()
    {
        var admin = _api.Token(tenantId: Second, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        var fields = new List<CustomFieldDefinitionView>();
        for (var i = 0; i < CrmApiCustomFieldsFactory.MaxActive; i++)
        {
            fields.Add(await Create(NewField("Opportunity"), Second, admin));
        }

        using (var over = await Send(HttpMethod.Post, Url(tenant: Second), admin, NewField("Opportunity")))
        {
            Assert.Equal(HttpStatusCode.Conflict, over.StatusCode);
            Assert.Equal("LimitReached", await Title(over));
        }
        var parked = await Create(NewField("Opportunity", isActive: false), Second, admin); // inactive ones do not count
        await Create(NewField("Lead"), Second, admin);                                       // nor other record types

        using (var reactivate = await Send(HttpMethod.Put, Url($"/{parked.Id}", Second), admin, new { isActive = true }))
        {
            Assert.Equal(HttpStatusCode.Conflict, reactivate.StatusCode);
        }
        await Update(fields[0].Id, new { isActive = false }, Second, admin);
        Assert.True((await Update(parked.Id, new { isActive = true }, Second, admin)).IsActive);
        Assert.True((await Update(parked.Id, new { label = "Still active" }, Second, admin)).IsActive); // an active field may change
    }

    // ---- delete ----

    [Fact]
    public async Task A_field_without_values_is_deleted_one_with_values_is_deactivated()
    {
        var unused = await Create(NewField("Lead"));
        var used = await Create(NewField("Lead"));
        FakeCustomFieldUsage.InUse[used.Id] = true;
        try
        {
            Assert.Equal("Deleted", (await Delete(unused.Id)).Outcome);
            using (var gone = await Send(HttpMethod.Get, Url($"/{unused.Id}"), _admin)) Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);

            Assert.Equal("Deactivated", (await Delete(used.Id)).Outcome);
            Assert.False((await Get(used.Id)).IsActive); // kept, with its values
            Assert.DoesNotContain(await List("?entityType=Lead", _api.Token()), f => f.Id == used.Id);

            using var missing = await Send(HttpMethod.Delete, Url($"/{Guid.NewGuid()}"), _admin);
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        }
        finally
        {
            FakeCustomFieldUsage.InUse.TryRemove(used.Id, out _);
        }
    }

    // ---- tenant isolation ----

    [Fact]
    public async Task Another_workspace_cannot_see_or_change_a_field()
    {
        var field = await Create(NewField("Account"));
        var secondAdmin = _api.Token(tenantId: Second, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");

        foreach (var (method, body) in new (HttpMethod, object?)[] { (HttpMethod.Get, null), (HttpMethod.Put, new { label = "Hijacked" }), (HttpMethod.Delete, null) })
        {
            using var response = await Send(method, Url($"/{field.Id}", Second), secondAdmin, body);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        }
        Assert.DoesNotContain(await List("?includeInactive=true", secondAdmin, Second), f => f.Id == field.Id);

        // A dev admin's token on the second workspace's URL.
        using (var mismatch = await Send(HttpMethod.Post, Url(tenant: Second), _admin, NewField("Account")))
        {
            Assert.Equal(HttpStatusCode.Forbidden, mismatch.StatusCode);
            Assert.Equal("TenantMismatch", await Title(mismatch));
        }
        var stored = await Get(field.Id);
        Assert.Equal(field.Label, stored.Label);
        Assert.Equal(Tenant, await _api.WithDb(db => db.Set<CustomFieldDefinition>().Where(d => d.Id == field.Id).Select(d => d.TenantId).SingleAsync()));
    }

    // ---- audit ----

    [Fact]
    public async Task Definition_changes_are_in_the_audit_log()
    {
        var field = await Create(NewField("Contact", type: "Picklist", options: new[] { "A", "B" }));
        await Update(field.Id, new { label = "Renamed", options = new[] { "A", "B" } }); // same options: not a change
        await Delete(field.Id);

        var rows = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == nameof(CustomFieldDefinition) && a.EntityId == field.Id.ToString())
            .OrderBy(a => a.CreatedAt).ToListAsync());
        Assert.Equal(new[] { "Create", "Update", "Delete" }, rows.Select(r => r.Action).ToArray());
        Assert.All(rows, r => Assert.Equal(_adminId, r.ActorId));

        var created = AuditCapture.ParseChanges(rows[0].Changes);
        Assert.Contains(new AuditChange("Key", null, field.Key), created);
        Assert.Contains(new AuditChange("EntityType", null, "Contact"), created);
        Assert.Contains(new AuditChange("Type", null, "Picklist"), created);
        Assert.Contains(new AuditChange("Options", null, "[\"A\",\"B\"]"), created);
        Assert.Equal(new[] { new AuditChange("Label", field.Label, "Renamed") }, AuditCapture.ParseChanges(rows[1].Changes));
        Assert.Equal(new[] { new AuditChange("Label", "Renamed", null) }, AuditCapture.ParseChanges(rows[2].Changes));
    }

    // ---- helpers ----

    private static string NewKey() => "t_" + Guid.NewGuid().ToString("N")[..12];

    private static object NewField(string entityType, string? key = null, string? label = null, string type = "Text",
        string[]? options = null, int? sortOrder = null, bool? isActive = null, string? helpText = null) =>
        new { entityType, key = key ?? NewKey(), label = label ?? "Test field", type, options, sortOrder, isActive, helpText };

    private static string Url(string suffix = "", string tenant = Tenant) => $"/api/{tenant}/CRM/CustomFieldDefinitions/v1{suffix}";

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string? bearer = null, object? body = null, string? apiKey = null)
    {
        using var request = new HttpRequestMessage(method, url);
        if (bearer is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        if (apiKey is not null) request.Headers.Add("X-Api-Key", apiKey);
        if (body is not null) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"{response.StatusCode}: {text}");
        return JsonSerializer.Deserialize<T>(text, Web)!;
    }

    private async Task<CustomFieldDefinitionView> Create(object body, string tenant = Tenant, string? admin = null)
    {
        using var response = await Send(HttpMethod.Post, Url(tenant: tenant), admin ?? _admin, body);
        return await Read<CustomFieldDefinitionView>(response, HttpStatusCode.Created);
    }

    private async Task<CustomFieldDefinitionView> Update(Guid id, object body, string tenant = Tenant, string? admin = null)
    {
        using var response = await Send(HttpMethod.Put, Url($"/{id}", tenant), admin ?? _admin, body);
        return await Read<CustomFieldDefinitionView>(response, HttpStatusCode.OK);
    }

    private async Task<CustomFieldDefinitionView> Get(Guid id)
    {
        using var response = await Send(HttpMethod.Get, Url($"/{id}"), _admin);
        return await Read<CustomFieldDefinitionView>(response, HttpStatusCode.OK);
    }

    private async Task<CustomFieldDeleteResult> Delete(Guid id)
    {
        using var response = await Send(HttpMethod.Delete, Url($"/{id}"), _admin);
        return await Read<CustomFieldDeleteResult>(response, HttpStatusCode.OK);
    }

    private async Task<List<CustomFieldDefinitionView>> List(string query, string bearer, string tenant = Tenant)
    {
        using var response = await Send(HttpMethod.Get, Url(query, tenant), bearer);
        return await Read<List<CustomFieldDefinitionView>>(response, HttpStatusCode.OK);
    }

    private static async Task<string?> Title(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.TryGetProperty("title", out var title) ? title.GetString() : null;
    }
}
