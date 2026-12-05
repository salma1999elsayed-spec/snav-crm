using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Auth.ApiKeys;
using CRM.CustomFields;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Custom fields step 2: CRM.CustomFieldValue and GET/PUT {Accounts|Contacts|Leads|Opportunitys}/v1/{id}/custom-fields.
/// Test fields have keys starting with "t_"; they and their values are removed before and after every test.
/// </summary>
public sealed class CustomFieldValueTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private const string Second = CrmApiFactory.SecondDevTenant;
    private const string Manager = CrmApiFactory.ManagerId;

    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _admin;
    private readonly string _manager;

    public CustomFieldValueTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
        _admin = api.Token(userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        _manager = api.Token(userId: Manager);
    }

    public Task InitializeAsync() => RemoveTestFields();

    public Task DisposeAsync() => RemoveTestFields();

    private async Task RemoveTestFields()
    {
        foreach (var tenant in new[] { Tenant, Second })
        {
            await _api.WithDb(tenant, async db =>
            {
                db.RemoveRange(await db.Set<CustomFieldValue>().Where(v => v.Key.StartsWith("t_")).ToListAsync());
                db.RemoveRange(await db.Set<CustomFieldDefinition>().Where(d => d.Key.StartsWith("t_")).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- types ----

    [Fact]
    public async Task Every_field_type_is_stored_and_read_back_typed()
    {
        var lead = await ManagersLead();
        var text = await Field("Lead", "Text", label: "A text");
        var longText = await Field("Lead", "LongText", label: "B long");
        var number = await Field("Lead", "Number", label: "C number");
        var date = await Field("Lead", "Date", label: "D date");
        var flag = await Field("Lead", "Checkbox", label: "E flag");
        var pick = await Field("Lead", "Picklist", label: "F pick", options: new[] { "Gold", "Silver" });

        var empty = Mine(await Values("Leads", lead, _manager));
        Assert.Equal(new[] { text, longText, number, date, flag, pick }, empty.Select(v => v.Key).ToArray()); // display order
        Assert.All(empty, v => Assert.Equal(JsonValueKind.Null, v.Value.ValueKind));
        Assert.Equal(new[] { "Gold", "Silver" }, empty[5].Options);

        var longValue = new string('L', 4000);
        var saved = Mine(await Put("Leads", lead, _manager, new Dictionary<string, object?>
        {
            [text] = "  hello  ", [longText] = longValue, [number] = 1234567890123.5m, [date] = "2026-11-28", [flag] = false, [pick] = "silver",
        }));
        Assert.Equal("hello", saved[0].Value.GetString());          // trimmed
        Assert.Equal(longValue, saved[1].Value.GetString());
        Assert.Equal(1234567890123.5m, saved[2].Value.GetDecimal()); // 12.5000 is shown as 12.5
        Assert.Equal("1234567890123.5", saved[2].Value.GetRawText());
        Assert.Equal("2026-11-28", saved[3].Value.GetString());
        Assert.False(saved[4].Value.GetBoolean());                  // false is a value, not empty
        Assert.Equal("Silver", saved[5].Value.GetString());         // the option's own spelling

        Assert.Equal(saved.Select(v => v.Value.GetRawText()), Mine(await Values("Leads", lead, _manager)).Select(v => v.Value.GetRawText()));
        Assert.Equal(6, await StoredCount(lead));

        // Only the keys sent change; null (or blank text) clears and removes the row.
        var cleared = Mine(await Put("Leads", lead, _manager, new Dictionary<string, object?> { [text] = null, [longText] = "   " }));
        Assert.Equal(JsonValueKind.Null, cleared[0].Value.ValueKind);
        Assert.Equal(JsonValueKind.Null, cleared[1].Value.ValueKind);
        Assert.Equal("2026-11-28", cleared[3].Value.GetString());
        Assert.Equal(4, await StoredCount(lead));
    }

    [Fact]
    public async Task Values_that_do_not_fit_their_field_are_refused_and_nothing_changes()
    {
        var lead = await ManagersLead();
        var text = await Field("Lead", "Text");
        var longText = await Field("Lead", "LongText");
        var number = await Field("Lead", "Number");
        var date = await Field("Lead", "Date");
        var flag = await Field("Lead", "Checkbox");
        var pick = await Field("Lead", "Picklist", options: new[] { "Gold", "Silver" });
        var inactive = await Field("Lead", "Text", isActive: false);
        var accountField = await Field("Account", "Text");

        var cases = new (string Key, object? Value, string Error)[]
        {
            (text, 123, "Expected text"),
            (text, new string('t', 256), "At most 255"),
            (longText, new string('l', 4001), "At most 4000"),
            (number, "12", "Expected a number"),
            (number, 1.23456m, "At most 4 decimal places"),
            (number, 100_000_000_000_000m, "too large"),
            (date, "2026-13-01", "yyyy-MM-dd"),
            (date, "28/11/2026", "yyyy-MM-dd"),
            (date, "2026-11-28T10:00:00Z", "yyyy-MM-dd"),
            (flag, "true", "Expected true or false"),
            (flag, 1, "Expected true or false"),
            (pick, "Bronze", "Not one of the options"),
            (pick, 1, "Expected one of the options"),
            ("t_unknown", "x", "has no custom field"),
            (inactive, "x", "is inactive"),
            (accountField, "x", "has no custom field"), // an Account field on a lead
        };
        foreach (var (key, value, error) in cases)
        {
            using var response = await PutRaw("Leads", lead, _manager, new Dictionary<string, object?> { [key] = value });
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == HttpStatusCode.BadRequest, $"{key}={JsonSerializer.Serialize(value)} → {response.StatusCode} {body}");
            Assert.Contains($"values.{key}", body);
            Assert.Contains(error, body);
        }

        // One bad value: the good ones in the same request are not saved either.
        using (var mixed = await PutRaw("Leads", lead, _manager, new Dictionary<string, object?> { [text] = "fine", [number] = "bad" }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, mixed.StatusCode);
        }
        Assert.Equal(0, await StoredCount(lead));
        using (var noValues = await PutRaw("Leads", lead, _manager, new { }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, noValues.StatusCode);
        }
    }

    [Fact]
    public async Task A_required_field_cannot_be_cleared_once_set()
    {
        var lead = await ManagersLead();
        var required = await Field("Lead", "Text", isRequired: true);
        var requiredFlag = await Field("Lead", "Checkbox", isRequired: true);
        var optional = await Field("Lead", "Text");

        // Not filled in yet is allowed (values are saved after the record); sending it empty is not.
        await Put("Leads", lead, _manager, new Dictionary<string, object?> { [optional] = "x" });
        await Put("Leads", lead, _manager, new Dictionary<string, object?> { [required] = "set", [requiredFlag] = false });
        foreach (var empty in new object?[] { null, "", "   " })
        {
            using var response = await PutRaw("Leads", lead, _manager, new Dictionary<string, object?> { [required] = empty });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Contains("is required and cannot be cleared", await response.Content.ReadAsStringAsync());
        }
        using (var flagCleared = await PutRaw("Leads", lead, _manager, new Dictionary<string, object?> { [requiredFlag] = null }))
        {
            Assert.Equal(HttpStatusCode.BadRequest, flagCleared.StatusCode);
        }
        var values = Mine(await Values("Leads", lead, _manager));
        Assert.Equal("set", values.Single(v => v.Key == required).Value.GetString());
        Assert.True(values.Single(v => v.Key == required).IsRequired);
    }

    [Fact]
    public async Task A_picklist_value_whose_option_was_removed_can_be_sent_back_unchanged()
    {
        var lead = await ManagersLead();
        var pick = await Field("Lead", "Picklist", options: new[] { "Gold", "Silver" });
        await Put("Leads", lead, _manager, new Dictionary<string, object?> { [pick] = "Silver" });
        await UpdateField(pick, new { options = new[] { "Gold" } }); // the admin removes Silver

        var kept = Mine(await Put("Leads", lead, _manager, new Dictionary<string, object?> { [pick] = "Silver" }));
        Assert.Equal("Silver", kept.Single().Value.GetString());
        using var other = await PutRaw("Leads", lead, _manager, new Dictionary<string, object?> { [pick] = "Bronze" });
        Assert.Equal(HttpStatusCode.BadRequest, other.StatusCode);
    }

    [Fact]
    public async Task All_four_record_types_have_their_own_fields_and_values()
    {
        var records = new Dictionary<string, Guid>
        {
            ["Accounts"] = await NewAccount(),
            ["Contacts"] = await NewContact(),
            ["Leads"] = await ManagersLead(),
            ["Opportunitys"] = await ManagersOpportunity(),
        };
        var keys = new Dictionary<string, string>();
        foreach (var (route, _) in records)
        {
            keys[route] = await Field(route.TrimEnd('s') == "Opportunity" ? "Opportunity" : route.TrimEnd('s'), "Text");
        }
        foreach (var (route, id) in records)
        {
            var saved = Mine(await Put(route, id, _manager, new Dictionary<string, object?> { [keys[route]] = $"value of {route}" }));
            Assert.Equal(keys[route], Assert.Single(saved).Key); // only this record type's field
            Assert.Equal($"value of {route}", Mine(await Values(route, id, _manager)).Single().Value.GetString());
        }
        await DeleteAccount(records["Accounts"]);
        await RemoveContact(records["Contacts"]);
    }

    // ---- access ----

    [Fact]
    public async Task Values_follow_the_team_visibility_rule_and_the_staff_policy()
    {
        var lead = await ManagersLead();
        var key = await Field("Lead", "Text");
        var rep = _api.Token(userId: CrmApiFactory.RepId); // the rep reports to the manager: the manager's lead is not theirs
        var portal = _api.Token(userType: "PortalCustomer", userId: Guid.NewGuid().ToString());
        var apiKey = await _api.WithServices(async sp =>
        {
            var (errors, created) = await sp.GetRequiredService<ApiKeyService>().CreateAsync(Tenant, Manager,
                new CreateApiKeyRequest("custom field values test", new[] { "leads:create" }, null, null, null, null), default);
            Assert.Null(errors);
            return created!.Key;
        });
        var body = new { values = new Dictionary<string, object?> { [key] = "x" } };

        foreach (var method in new[] { HttpMethod.Get, HttpMethod.Put })
        {
            var payload = method == HttpMethod.Put ? body : null;
            using (var hidden = await Send(method, Url("Leads", lead), rep, payload)) Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode);
            using (var missing = await Send(method, Url("Leads", Guid.NewGuid()), _manager, payload)) Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
            using (var wrongType = await Send(method, Url("Contacts", lead), _manager, payload)) Assert.Equal(HttpStatusCode.NotFound, wrongType.StatusCode);
            using (var customer = await Send(method, Url("Leads", lead), portal, payload)) Assert.Equal(HttpStatusCode.Forbidden, customer.StatusCode);
            using (var keyCall = await Send(method, Url("Leads", lead), apiKey: apiKey, body: payload)) Assert.Equal(HttpStatusCode.Forbidden, keyCall.StatusCode);
            using (var anonymous = await Send(method, Url("Leads", lead), body: payload)) Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        Assert.Equal(0, await StoredCount(lead));

        // The owner and an admin may.
        await Put("Leads", lead, _manager, new Dictionary<string, object?> { [key] = "by the owner" });
        Assert.Equal("by the owner", Mine(await Values("Leads", lead, _admin)).Single().Value.GetString());
        using (var other = await Send(HttpMethod.Get, $"/api/{Tenant}/CRM/Invoices/v1/{lead}/custom-fields", _manager))
        {
            Assert.Equal(HttpStatusCode.NotFound, other.StatusCode); // not a record type with custom fields
        }
    }

    [Fact]
    public async Task Another_workspace_sees_neither_the_record_nor_its_fields()
    {
        var lead = await ManagersLead();
        var key = await Field("Lead", "Text");
        var secondAdmin = _api.Token(tenantId: Second, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        await Field("Lead", "Text", tenant: Second, admin: secondAdmin, key: key); // the same key in the other workspace
        await Put("Leads", lead, _manager, new Dictionary<string, object?> { [key] = "dev value" });

        using (var read = await Send(HttpMethod.Get, Url("Leads", lead, Second), secondAdmin)) Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
        using (var write = await Send(HttpMethod.Put, Url("Leads", lead, Second), secondAdmin, new { values = new Dictionary<string, object?> { [key] = "x" } }))
        {
            Assert.Equal(HttpStatusCode.NotFound, write.StatusCode);
        }
        using (var mismatch = await Send(HttpMethod.Get, Url("Leads", lead, Second), _manager))
        {
            Assert.Equal(HttpStatusCode.Forbidden, mismatch.StatusCode);
            Assert.Contains("TenantMismatch", await mismatch.Content.ReadAsStringAsync());
        }
        var fields = Mine(await Values("Leads", lead, _manager));
        Assert.Equal("dev value", Assert.Single(fields).Value.GetString()); // the dev field only, its value intact
    }

    // ---- audit and cleanup ----

    [Fact]
    public async Task Value_changes_are_one_update_of_the_record_and_go_with_it()
    {
        var account = await NewAccount();
        var tier = await Field("Account", "Picklist", options: new[] { "Gold", "Silver" });
        var seats = await Field("Account", "Number");

        await Put("Accounts", account, _manager, new Dictionary<string, object?> { [tier] = "Gold", [seats] = 5 });
        await Put("Accounts", account, _manager, new Dictionary<string, object?> { [tier] = "Silver", [seats] = null });
        await Put("Accounts", account, _manager, new Dictionary<string, object?> { [tier] = "Silver" }); // no change: no row
        await DeleteAccount(account);

        var rows = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == "Account" && a.EntityId == account.ToString()).OrderBy(a => a.CreatedAt).ToListAsync());
        Assert.Equal(new[] { "Create", "Update", "Update", "Delete" }, rows.Select(r => r.Action).ToArray());
        Assert.Equal(new[] { new AuditChange("cf." + seats, null, "5"), new AuditChange("cf." + tier, null, "Gold") }
            .OrderBy(c => c.Field, StringComparer.Ordinal), AuditCapture.ParseChanges(rows[1].Changes));
        Assert.Equal(new[] { new AuditChange("cf." + seats, "5", null), new AuditChange("cf." + tier, "Gold", "Silver") }
            .OrderBy(c => c.Field, StringComparer.Ordinal), AuditCapture.ParseChanges(rows[2].Changes));
        Assert.All(rows.Take(3), r => Assert.Equal(Manager, r.ActorId));
        Assert.Equal(0, await _api.WithDb(db => db.Set<AuditLog>().IgnoreQueryFilters().CountAsync(a => a.EntityName == nameof(CustomFieldValue))));

        // The record's delete took its values in the same save.
        Assert.Equal(0, await StoredCount(account));
    }

    [Fact]
    public async Task Removing_a_record_through_the_context_removes_its_values_too()
    {
        var contact = await NewContact();
        var key = await Field("Contact", "Text");
        await Put("Contacts", contact, _manager, new Dictionary<string, object?> { [key] = "goes with the contact" });
        Assert.Equal(1, await StoredCount(contact));

        await RemoveContact(contact);
        Assert.Equal(0, await StoredCount(contact));
    }

    [Fact]
    public async Task Deleting_a_field_with_values_deactivates_it_and_keeps_the_values()
    {
        var lead = await ManagersLead();
        var used = await Field("Lead", "Text");
        var unused = await Field("Lead", "Text");
        await Put("Leads", lead, _manager, new Dictionary<string, object?> { [used] = "keep me" });

        Assert.Equal("Deactivated", await DeleteField(used));
        Assert.Equal("Deleted", await DeleteField(unused));

        Assert.Empty(Mine(await Values("Leads", lead, _manager))); // inactive fields are not shown
        Assert.Equal(1, await StoredCount(lead));                   // but the value is kept
        await UpdateField(used, new { isActive = true });
        Assert.Equal("keep me", Mine(await Values("Leads", lead, _manager)).Single().Value.GetString());
    }

    // ---- helpers ----

    private sealed record ValueView(string Key, string Label, string Type, List<string> Options, bool IsRequired, string? HelpText,
        int SortOrder, JsonElement Value);

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private static List<ValueView> Mine(List<ValueView> values) => values.Where(v => v.Key.StartsWith("t_")).ToList();

    private static string Url(string route, Guid id, string tenant = Tenant) => $"/api/{tenant}/CRM/{route}/v1/{id}/custom-fields";

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string? bearer = null, object? body = null, string? apiKey = null)
    {
        using var request = new HttpRequestMessage(method, url);
        if (bearer is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        if (apiKey is not null) request.Headers.Add("X-Api-Key", apiKey);
        if (body is not null) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private static async Task<T> Read<T>(HttpResponseMessage response, HttpStatusCode expected)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == expected, $"{response.StatusCode}: {text}");
        return JsonSerializer.Deserialize<T>(text, Web)!;
    }

    private async Task<List<ValueView>> Values(string route, Guid id, string bearer)
    {
        using var response = await Send(HttpMethod.Get, Url(route, id), bearer);
        return await Read<List<ValueView>>(response, HttpStatusCode.OK);
    }

    private Task<HttpResponseMessage> PutRaw(string route, Guid id, string bearer, object values) =>
        Send(HttpMethod.Put, Url(route, id), bearer, values is Dictionary<string, object?> ? new { values } : values);

    private async Task<List<ValueView>> Put(string route, Guid id, string bearer, Dictionary<string, object?> values)
    {
        using var response = await PutRaw(route, id, bearer, values);
        return await Read<List<ValueView>>(response, HttpStatusCode.OK);
    }

    private async Task<string> Field(string entityType, string type, string? label = null, string[]? options = null,
        bool isRequired = false, bool isActive = true, string tenant = Tenant, string? admin = null, string? key = null)
    {
        key ??= "t_" + Guid.NewGuid().ToString("N")[..12];
        using var response = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/CustomFieldDefinitions/v1", admin ?? _admin,
            new { entityType, key, label = label ?? key, type, options, isRequired, isActive });
        await Read<CustomFieldDefinitionView>(response, HttpStatusCode.Created);
        return key;
    }

    private async Task<Guid> FieldId(string key) =>
        await _api.WithDb(db => db.Set<CustomFieldDefinition>().Where(d => d.Key == key).Select(d => d.Id).SingleAsync());

    private async Task UpdateField(string key, object body)
    {
        using var response = await Send(HttpMethod.Put, $"/api/{Tenant}/CRM/CustomFieldDefinitions/v1/{await FieldId(key)}", _admin, body);
        await Read<CustomFieldDefinitionView>(response, HttpStatusCode.OK);
    }

    private async Task<string> DeleteField(string key)
    {
        using var response = await Send(HttpMethod.Delete, $"/api/{Tenant}/CRM/CustomFieldDefinitions/v1/{await FieldId(key)}", _admin);
        return (await Read<CustomFieldDeleteResult>(response, HttpStatusCode.OK)).Outcome;
    }

    private Task<int> StoredCount(Guid recordId) =>
        _api.WithDb(db => db.Set<CustomFieldValue>().CountAsync(v => v.RecordId == recordId));

    private Task<Guid> ManagersLead() =>
        _api.WithDb(db => db.Set<CRM.Models.Lead>().Where(l => l.OwnerId == Manager).OrderBy(l => l.Id).Select(l => l.Id).FirstAsync());

    private Task<Guid> ManagersOpportunity() =>
        _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.OwnerId == Manager).OrderBy(o => o.Id).Select(o => o.Id).FirstAsync());

    private async Task<Guid> NewAccount()
    {
        using var response = await Send(HttpMethod.Post, $"/api/{Tenant}/CRM/Accounts/v1", _manager, new { name = $"cf-test-{Guid.NewGuid():N}" });
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, text);
        using var json = JsonDocument.Parse(text);
        return json.RootElement.GetProperty("id").GetGuid();
    }

    private async Task DeleteAccount(Guid id)
    {
        using var response = await Send(HttpMethod.Delete, $"/api/{Tenant}/CRM/Accounts/v1/{id}", _manager);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task<Guid> NewContact()
    {
        var id = Guid.NewGuid();
        await _api.WithDb(db =>
        {
            db.Add(new CRM.Models.Contact(null, null, null, $"cf-test {id:N}", null, null, null, null, null, null)
                { Id = id, CreatedBy = Manager, OwnerId = Manager });
            return db.SaveChangesAsync();
        });
        return id;
    }

    private Task RemoveContact(Guid id) =>
        _api.WithDb(async db =>
        {
            db.Remove(await db.Set<CRM.Models.Contact>().SingleAsync(c => c.Id == id));
            return await db.SaveChangesAsync();
        });
}
