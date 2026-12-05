using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CRM.Audit;
using CRM.Auth.ApiKeys;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with an export cap of 3 audit rows.</summary>
public sealed class CrmApiAuditExportCapFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Audit__ExportMaxRows"] = "3",
    };
}

/// <summary>Shared helpers: each test acts as an admin of its own (a new user id), so its rows are its own.</summary>
public abstract class AuditEndpointTestBase
{
    protected const string Tenant = CrmApiFactory.DevTenant;
    protected const string Second = CrmApiFactory.SecondDevTenant;

    protected readonly CrmApiFactory Api;
    protected readonly HttpClient Client;

    protected AuditEndpointTestBase(CrmApiFactory api)
    {
        Api = api;
        Client = api.CreateClient();
    }

    protected string NewAdmin(out string token, string tenant = Tenant)
    {
        var id = Guid.NewGuid().ToString();
        token = Api.Token(tenantId: tenant, userId: id, roles: "CRM.Admin");
        return id;
    }

    protected async Task<HttpResponseMessage> Send(HttpMethod method, string url, string? bearer = null, object? body = null,
        string? apiKey = null)
    {
        using var request = new HttpRequestMessage(method, url);
        if (bearer is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        if (apiKey is not null) request.Headers.Add("X-Api-Key", apiKey);
        if (body is not null) request.Content = JsonContent.Create(body);
        return await Client.SendAsync(request);
    }

    protected static string Url(string tenant, string query = "", bool export = false) =>
        $"/api/{tenant}/CRM/AuditLog/v1{(export ? "/export" : "")}{(query.Length > 0 ? "?" + query : "")}";

    protected async Task<Guid> CreateAccount(string token, string name, string tenant = Tenant)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{tenant}/CRM/Accounts/v1", token, new { name });
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, text);
        using var json = JsonDocument.Parse(text);
        return json.RootElement.GetProperty("id").GetGuid();
    }

    /// <summary>A PUT of the whole record as the client sends it (owner included: a PUT without it would clear it).</summary>
    protected async Task Rename(string token, string ownerId, Guid id, string name)
    {
        using var response = await Send(HttpMethod.Put, $"/api/{Tenant}/CRM/Accounts/v1", token, new { id, name, ownerName = ownerId });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    protected async Task Delete(string token, Guid id, string tenant = Tenant)
    {
        using var response = await Send(HttpMethod.Delete, $"/api/{tenant}/CRM/Accounts/v1/{id}", token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    protected static async Task<(int Total, int PageIndex, int PageSize, int TotalPages, List<AuditLogItem> Items)> Page(HttpResponseMessage response)
    {
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, text);
        var page = JsonSerializer.Deserialize<AuditLogPage>(text, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        return (page.TotalItems, page.PageIndex, page.PageSize, page.TotalPages, page.Items.ToList());
    }

    protected static async Task<string?> Title(HttpResponseMessage response)
    {
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.TryGetProperty("title", out var title) ? title.GetString() : null;
    }

    protected Task<List<AuditLog>> ExportRowsBy(string adminId) =>
        Api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.Action == AuditActions.Export && a.ActorId == adminId).OrderBy(a => a.CreatedAt).ToListAsync());

    protected static string Marker(string prefix) => $"{prefix}-{Guid.NewGuid():N}";
}

/// <summary>
/// Audit log step 2: GET api/{tenant}/CRM/AuditLog/v1 (page, newest first, filters) and /export (CSV), admins only.
/// </summary>
public sealed class AuditLogEndpointTests : AuditEndpointTestBase, IClassFixture<CrmApiAuditFactory>
{
    public AuditLogEndpointTests(CrmApiAuditFactory api) : base(api) { }

    [Fact]
    public async Task Only_workspace_admins_may_read_or_export_the_log()
    {
        NewAdmin(out var admin);
        var staff = Api.Token(); // the manager: staff, no CRM.Admin
        var portal = Api.Token(userType: "PortalCustomer", userId: Guid.NewGuid().ToString());
        var apiKey = await Api.WithServices(async sp =>
        {
            var (errors, created) = await sp.GetRequiredService<ApiKeyService>().CreateAsync(Tenant, CrmApiFactory.ManagerId,
                new CreateApiKeyRequest("audit endpoint test", new[] { "leads:create" }, null, null, null, null), default);
            Assert.Null(errors);
            return created!.Key;
        });

        foreach (var export in new[] { false, true })
        {
            var url = Url(Tenant, "action=Login", export);
            using (var ok = await Send(HttpMethod.Get, url, admin)) Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
            using (var notAdmin = await Send(HttpMethod.Get, url, staff)) Assert.Equal(HttpStatusCode.Forbidden, notAdmin.StatusCode);
            using (var customer = await Send(HttpMethod.Get, url, portal)) Assert.Equal(HttpStatusCode.Forbidden, customer.StatusCode);
            // The Admin policy reads bearer tokens only (as for ApiKeys/v1): a key is no credential here at all.
            using (var key = await Send(HttpMethod.Get, url, apiKey: apiKey)) Assert.Equal(HttpStatusCode.Unauthorized, key.StatusCode);
            using (var anonymous = await Send(HttpMethod.Get, url)) Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
    }

    [Fact]
    public async Task The_page_is_newest_first_and_filters_by_entity_action_actor_and_dates()
    {
        var adminId = NewAdmin(out var admin);
        var name = Marker("audit-page");
        var id = await CreateAccount(admin, name);
        await Rename(admin, adminId, id, name + " renamed");
        await Delete(admin, id);

        using (var all = await Send(HttpMethod.Get, Url(Tenant, $"entityName=Account&entityId={id}"), admin))
        {
            Assert.Contains("no-store", all.Headers.CacheControl?.ToString());
            var page = await Page(all);
            Assert.Equal(3, page.Total);
            Assert.Equal(new[] { "Delete", "Update", "Create" }, page.Items.Select(i => i.Action).ToArray());
            Assert.All(page.Items, i => Assert.Equal(adminId, i.ActorId));
            Assert.Equal(CrmApiAuditFactory.ClientIp, page.Items[0].IpAddress);
            Assert.Equal(new[] { new AuditChange("Name", name, name + " renamed") }, page.Items[1].Changes);
        }

        using (var second = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}&pageSize=1&pageIndex=2"), admin))
        {
            var page = await Page(second);
            Assert.Equal((3, 2, 1, 3), (page.Total, page.PageIndex, page.PageSize, page.TotalPages));
            Assert.Equal("Update", Assert.Single(page.Items).Action);
        }

        using (var updates = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}&action=update"), admin)) // any case
        {
            Assert.Equal("Update", Assert.Single((await Page(updates)).Items).Action);
        }
        using (var mine = await Send(HttpMethod.Get, Url(Tenant, $"actorId={adminId}"), admin))
        {
            Assert.Equal(3, (await Page(mine)).Total); // this admin did nothing else
        }

        var updatedAt = (await Page(await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}&action=Update"), admin))).Items[0].CreatedAt;
        var at = Uri.EscapeDataString(updatedAt.ToString("O"));
        using (var fromUpdate = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}&from={at}"), admin)) // from: inclusive
        {
            Assert.Equal(new[] { "Delete", "Update" }, (await Page(fromUpdate)).Items.Select(i => i.Action).ToArray());
        }
        using (var beforeUpdate = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}&to={at}"), admin)) // to: exclusive
        {
            Assert.Equal(new[] { "Create" }, (await Page(beforeUpdate)).Items.Select(i => i.Action).ToArray());
        }
    }

    [Fact]
    public async Task Bad_filters_get_400_and_page_sizes_are_held_to_the_limits()
    {
        NewAdmin(out var admin);
        using (var action = await Send(HttpMethod.Get, Url(Tenant, "action=Bogus"), admin))
        {
            Assert.Equal(HttpStatusCode.BadRequest, action.StatusCode);
            Assert.Contains("Unknown action", await action.Content.ReadAsStringAsync());
        }
        using (var dates = await Send(HttpMethod.Get, Url(Tenant, "from=2026-11-02T00:00:00Z&to=2026-11-01T00:00:00Z", export: true), admin))
        {
            Assert.Equal(HttpStatusCode.BadRequest, dates.StatusCode);
            Assert.Contains("'to' must be later", await dates.Content.ReadAsStringAsync());
        }
        using (var notADate = await Send(HttpMethod.Get, Url(Tenant, "from=yesterday"), admin))
        {
            Assert.Equal(HttpStatusCode.BadRequest, notADate.StatusCode);
        }
        using (var huge = await Send(HttpMethod.Get, Url(Tenant, "pageSize=100000&pageIndex=-3"), admin))
        {
            var page = await Page(huge);
            Assert.Equal((1, AuditLogEndpoint.MaxPageSize), (page.PageIndex, page.PageSize));
        }
        using (var none = await Send(HttpMethod.Get, Url(Tenant, "action=Login"), admin))
        {
            Assert.Equal(AuditLogEndpoint.DefaultPageSize, (await Page(none)).PageSize);
        }
    }

    [Fact]
    public async Task Each_tenant_reads_and_exports_only_its_own_log()
    {
        NewAdmin(out var admin);
        NewAdmin(out var secondAdmin, Second);
        var id = await CreateAccount(admin, Marker("audit-isolation"));
        try
        {
            // The second workspace's admin asks for the dev record by id: nothing.
            using (var list = await Send(HttpMethod.Get, Url(Second, $"entityId={id}"), secondAdmin))
            {
                Assert.Equal(0, (await Page(list)).Total);
            }
            using (var export = await Send(HttpMethod.Get, Url(Second, $"entityId={id}", export: true), secondAdmin))
            {
                Assert.Equal(HttpStatusCode.OK, export.StatusCode);
                var lines = (await export.Content.ReadAsStringAsync()).Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
                Assert.Single(lines); // the header only
            }
            // A dev admin's token on the second workspace's URL.
            foreach (var export in new[] { false, true })
            {
                using var mismatch = await Send(HttpMethod.Get, Url(Second, "", export), admin);
                Assert.Equal(HttpStatusCode.Forbidden, mismatch.StatusCode);
                Assert.Equal("TenantMismatch", await Title(mismatch));
            }
        }
        finally
        {
            await Delete(admin, id);
        }
    }

    [Fact]
    public async Task The_export_is_a_utf8_csv_with_one_line_per_change_and_neutralised_formulas()
    {
        var adminId = NewAdmin(out var admin);
        var created = "=HYPERLINK(\"http://evil.example\"),\"x\"";
        var renamed = "-2+3\nsecond line";
        var id = await CreateAccount(admin, created);
        await Rename(admin, adminId, id, renamed);

        using var response = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}", export: true), admin);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/csv", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("utf-8", response.Content.Headers.ContentType?.CharSet);
        Assert.Equal("attachment", response.Content.Headers.ContentDisposition?.DispositionType);
        Assert.Matches(@"^audit-log-\d{8}-\d{6}\.csv$", response.Content.Headers.ContentDisposition?.FileName?.Trim('"'));
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());

        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        var lines = Encoding.UTF8.GetString(bytes[3..]).Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal(string.Join(",", AuditCsv.Header), lines[0]);

        var rows = await Api.WithDb(db => db.Set<AuditLog>().AsNoTracking().Where(a => a.EntityId == id.ToString())
            .OrderByDescending(a => a.CreatedAt).ToListAsync());
        var createChanges = AuditCapture.ParseChanges(rows[1].Changes).Count;
        Assert.Equal(1 + 1 + createChanges, lines.Length); // header, the update's one change, one line per created value
        Assert.StartsWith(rows[0].CreatedAt.ToString("O"), lines[1]); // newest first

        // The update: old value quoted (comma, quotes) and neutralised (=); new value quoted (line break) and neutralised (-).
        var update = lines[1];
        Assert.Contains(",Update,User," + adminId + ",", update);
        Assert.Contains(",Name,\"'=HYPERLINK(\"\"http://evil.example\"\"),\"\"x\"\"\",\"'-2+3\nsecond line\",", update);
        Assert.Contains("," + CrmApiAuditFactory.ClientIp + ",Account," + id + ",", update);
        Assert.EndsWith("," + rows[0].Id, update);
        Assert.Contains(lines.Skip(2), l => l.Contains(",Create,") && l.Contains(",Name,,\"'=HYPERLINK("));

        await Delete(admin, id);
    }

    [Fact]
    public async Task Every_export_is_audited_with_its_filters_and_row_count_and_not_in_its_own_file()
    {
        var adminId = NewAdmin(out var admin);
        var id = await CreateAccount(admin, Marker("audit-export"));
        await Delete(admin, id);

        using (var first = await Send(HttpMethod.Get, Url(Tenant, $"entityName=Account&entityId={id}", export: true), admin))
        {
            Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        }
        var export = Assert.Single(await ExportRowsBy(adminId));
        Assert.Equal(nameof(AuditLog), export.EntityName);
        Assert.Equal(CrmApiAuditFactory.ClientIp, export.IpAddress);
        Assert.Equal(new[]
        {
            new AuditChange("filter.entityName", null, "Account"),
            new AuditChange("filter.entityId", null, id.ToString()),
            new AuditChange("rows", null, "2"),
        }, AuditCapture.ParseChanges(export.Changes));

        // A second export of this admin's exports holds the first one, not itself.
        using var second = await Send(HttpMethod.Get, Url(Tenant, $"actorId={adminId}&action=Export", export: true), admin);
        var csv = await second.Content.ReadAsStringAsync();
        var exports = await ExportRowsBy(adminId);
        Assert.Equal(2, exports.Count);
        Assert.Contains(exports[0].Id.ToString(), csv);
        Assert.DoesNotContain(exports[1].Id.ToString(), csv);
        Assert.Contains(new AuditChange("rows", null, "1"), AuditCapture.ParseChanges(exports[1].Changes));
    }

    [Fact]
    public async Task A_cross_origin_frontend_can_read_the_export_file_name()
    {
        NewAdmin(out var admin);
        const string frontend = "http://localhost:4236"; // a Cors:AllowedOrigins default (ng serve)

        using var request = new HttpRequestMessage(HttpMethod.Get, Url(Tenant, "action=Login", export: true));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", admin);
        request.Headers.Add("Origin", frontend);
        using var response = await Client.SendAsync(request);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(frontend, Assert.Single(response.Headers.GetValues("Access-Control-Allow-Origin")));
        var exposed = string.Join(",", response.Headers.GetValues("Access-Control-Expose-Headers"));
        Assert.Contains("Content-Disposition", exposed.Split(',', StringSplitOptions.TrimEntries), StringComparer.OrdinalIgnoreCase);
        Assert.Matches(@"^audit-log-\d{8}-\d{6}\.csv$", response.Content.Headers.ContentDisposition?.FileName?.Trim('"'));

        // An origin that is not allowed gets no CORS headers at all: nothing is exposed to it.
        using var other = new HttpRequestMessage(HttpMethod.Get, Url(Tenant, "action=Login", export: true));
        other.Headers.Authorization = new AuthenticationHeaderValue("Bearer", admin);
        other.Headers.Add("Origin", "https://evil.example");
        using var refused = await Client.SendAsync(other);
        Assert.False(refused.Headers.Contains("Access-Control-Allow-Origin"));
        Assert.False(refused.Headers.Contains("Access-Control-Expose-Headers"));
    }

    [Theory]
    [InlineData(null, "")]
    [InlineData("", "")]
    [InlineData("plain", "plain")]
    [InlineData("=1+1", "'=1+1")]
    [InlineData("+1", "'+1")]
    [InlineData("-1", "'-1")]
    [InlineData("@SUM(A1)", "'@SUM(A1)")]
    [InlineData("\tTab", "'\tTab")]
    [InlineData("\rCR", "\"'\rCR\"")]
    [InlineData("a,b", "\"a,b\"")]
    [InlineData("say \"hi\"", "\"say \"\"hi\"\"\"")]
    [InlineData("two\nlines", "\"two\nlines\"")]
    [InlineData("a=b", "a=b")] // only a leading formula character counts
    public void Cells_are_neutralised_then_quoted(string? value, string expected) =>
        Assert.Equal(expected, AuditCsv.Cell(value));
}

/// <summary>Audit:ExportMaxRows: an export that would hold more rows is refused, and nothing is audited for it.</summary>
public sealed class AuditLogExportCapTests : AuditEndpointTestBase, IClassFixture<CrmApiAuditExportCapFactory>
{
    public AuditLogExportCapTests(CrmApiAuditExportCapFactory api) : base(api) { }

    [Fact]
    public async Task An_export_over_the_cap_gets_400_and_writes_no_export_row()
    {
        var adminId = NewAdmin(out var admin);
        var name = Marker("audit-cap");
        var id = await CreateAccount(admin, name);
        await Rename(admin, adminId, id, name + " 2");
        await Rename(admin, adminId, id, name + " 3");

        using (var atCap = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}", export: true), admin))
        {
            Assert.Equal(HttpStatusCode.OK, atCap.StatusCode); // 3 rows: exactly the cap
        }

        await Rename(admin, adminId, id, name + " 4");
        using (var over = await Send(HttpMethod.Get, Url(Tenant, $"entityId={id}", export: true), admin))
        {
            Assert.Equal(HttpStatusCode.BadRequest, over.StatusCode);
            Assert.Equal("ExportTooLarge", await Title(over));
            var detail = await over.Content.ReadAsStringAsync();
            Assert.Contains("match 4 audit rows", detail);
            Assert.Contains("at most 3", detail);
        }
        Assert.Single(await ExportRowsBy(adminId)); // only the export that was sent

        await Delete(admin, id);
    }
}
