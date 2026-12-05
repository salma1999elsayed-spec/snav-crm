using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// No-Code list views: a saved view keeps its visible columns (in order) and its sort next to its filters, and each
/// user pins the view a record type's list opens with, without changing anyone's shared view.
/// </summary>
public sealed class ListViewLayoutTests : IClassFixture<CrmApiFactory>
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;

    public ListViewLayoutTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private string ManagerToken => _api.Token(userId: CrmApiFactory.ManagerId);
    private string RepToken => _api.Token(userId: CrmApiFactory.RepId);

    [Fact]
    public async Task A_view_keeps_its_columns_in_order_and_its_sort()
    {
        var name = $"cols-{Guid.NewGuid():N}";
        using var created = await Send(HttpMethod.Post, "ListViews/v1/", RepToken, $$"""
            {"name":"{{name}}","entityType":"account","visibility":"OnlyMe","filtersJson":"{\"filterType\":\"Customer\"}",
             "columns":["industry","billingCity","phone"],"sortField":"billingCity","sortDirection":"desc"}
            """);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var view = await Json(created);
        var id = view.GetProperty("id").GetGuid();
        Assert.Equal(new[] { "industry", "billingCity", "phone" }, Strings(view.GetProperty("columns")));
        Assert.Equal("billingCity", view.GetProperty("sortField").GetString());
        Assert.Equal("desc", view.GetProperty("sortDirection").GetString());

        // Read back as the list page does.
        var listed = await Find("account", RepToken, id);
        Assert.Equal(new[] { "industry", "billingCity", "phone" }, Strings(listed.GetProperty("columns")));
        Assert.Equal("{\"filterType\":\"Customer\"}", listed.GetProperty("filtersJson").GetString());

        // Reordered and re-sorted.
        using var updated = await Send(HttpMethod.Put, "ListViews/v1/", RepToken, $$"""
            {"id":"{{id}}","name":"{{name}}","visibility":"OnlyMe","filtersJson":"{}",
             "columns":["phone","industry"],"sortField":"name","sortDirection":"asc"}
            """);
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        var stored = await _api.WithDb(db => db.Set<CRM.Models.ListView>().AsNoTracking().SingleAsync(v => v.Id == id));
        Assert.Equal("""["phone","industry"]""", stored.ColumnsJson);
        Assert.Equal(("name", "asc"), (stored.SortField, stored.SortDirection));

        // A client that leaves them out (an older client, gRPC) keeps them.
        using var renamed = await Send(HttpMethod.Put, "ListViews/v1/", RepToken, $$"""
            {"id":"{{id}}","name":"{{name}}-2","visibility":"OnlyMe","filtersJson":"{}"}
            """);
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        var kept = await Json(renamed);
        Assert.Equal(new[] { "phone", "industry" }, Strings(kept.GetProperty("columns")));
        Assert.Equal("name", kept.GetProperty("sortField").GetString());

        // Empty clears them back to the page's defaults.
        using var cleared = await Send(HttpMethod.Put, "ListViews/v1/", RepToken, $$"""
            {"id":"{{id}}","name":"{{name}}-2","visibility":"OnlyMe","filtersJson":"{}","columns":[],"sortField":""}
            """);
        var none = await Json(cleared);
        Assert.Empty(Strings(none.GetProperty("columns")));
        Assert.Equal(JsonValueKind.Null, none.GetProperty("sortField").ValueKind);
        Assert.Equal(JsonValueKind.Null, none.GetProperty("sortDirection").ValueKind);
    }

    [Fact]
    public async Task Views_saved_before_columns_existed_read_as_the_page_defaults()
    {
        var id = Guid.NewGuid();
        await _api.WithDb(async db =>
        {
            db.Add(new CRM.Models.ListView($"old-{id:N}", "contact", "OnlyMe", CrmApiFactory.RepId, null) { Id = id });
            db.Add(new CRM.Models.ListView($"broken-{id:N}", "contact", "OnlyMe", CrmApiFactory.RepId, null)
            { Id = Guid.NewGuid(), ColumnsJson = "not json" });
            await db.SaveChangesAsync();
            return 0;
        });

        var old = await Find("contact", RepToken, id);
        Assert.Empty(Strings(old.GetProperty("columns")));
        Assert.Equal(JsonValueKind.Null, old.GetProperty("sortField").ValueKind);

        // An unreadable column list never breaks the list.
        using var all = await Send(HttpMethod.Post, "ListViews/v1/GetAll", RepToken, """{"entityType":"contact"}""");
        Assert.Equal(HttpStatusCode.OK, all.StatusCode);
    }

    [Theory]
    [InlineData("""["name","name"]""", null, null, "Columns")]
    [InlineData("""["drop table;"]""", null, null, "Columns")]
    [InlineData("""["name"]""", "\"name\"", "\"sideways\"", "SortDirection")]
    [InlineData("""["name"]""", null, "\"asc\"", "SortDirection")]
    [InlineData("""["name"]""", "\"1bad\"", "\"asc\"", "SortField")]
    public async Task Bad_columns_or_sort_are_refused_with_the_reason(string columns, string? sortField, string? sortDirection, string field)
    {
        using var response = await Send(HttpMethod.Post, "ListViews/v1/", RepToken, $$"""
            {"name":"bad-{{Guid.NewGuid():N}}","entityType":"lead","visibility":"OnlyMe",
             "columns":{{columns}},"sortField":{{sortField ?? "null"}},"sortDirection":{{sortDirection ?? "null"}}}
            """);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(field, await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Each_user_pins_their_own_default_view()
    {
        // The rep shares a view; the manager pins it, the rep pins a built-in one.
        using var created = await Send(HttpMethod.Post, "ListViews/v1/", RepToken, $$"""
            {"name":"shared-{{Guid.NewGuid():N}}","entityType":"opportunity","visibility":"AllUsers","columns":["stage"]}
            """);
        var shared = (await Json(created)).GetProperty("id").GetGuid();

        Assert.Equal(JsonValueKind.Null, (await Default("opportunity", ManagerToken)).ValueKind);
        Assert.Equal(HttpStatusCode.OK, (await Pin("opportunity", ManagerToken, $"\"{shared}\"")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Pin("opportunity", RepToken, "\"builtin:closing-this-month\"")).StatusCode);

        Assert.Equal(shared.ToString(), (await Default("opportunity", ManagerToken)).GetString());
        Assert.Equal("builtin:closing-this-month", (await Default("opportunity", RepToken)).GetString());
        // Pinning changed nothing on the shared view.
        Assert.Equal(new[] { "stage" }, Strings((await Find("opportunity", ManagerToken, shared)).GetProperty("columns")));

        // Repinning replaces; one row per user and type.
        Assert.Equal(HttpStatusCode.OK, (await Pin("opportunity", ManagerToken, "\"builtin:all\"")).StatusCode);
        Assert.Equal("builtin:all", (await Default("opportunity", ManagerToken)).GetString());
        var rows = await _api.WithDb(db => db.Set<CRM.Models.ListViewDefault>()
            .CountAsync(d => d.UserId == CrmApiFactory.ManagerId && d.EntityType == "opportunity"));
        Assert.Equal(1, rows);

        // Unpin.
        Assert.Equal(HttpStatusCode.OK, (await Pin("opportunity", ManagerToken, "null")).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Default("opportunity", ManagerToken)).ValueKind);
    }

    [Fact]
    public async Task A_pinned_view_must_be_one_the_user_sees_and_reads_as_none_once_gone()
    {
        using var created = await Send(HttpMethod.Post, "ListViews/v1/", RepToken, $$"""
            {"name":"mine-{{Guid.NewGuid():N}}","entityType":"case","visibility":"OnlyMe"}
            """);
        var repOnly = (await Json(created)).GetProperty("id").GetGuid();

        // Someone else's private view, or a view of another record type, cannot be pinned.
        Assert.Equal(HttpStatusCode.NotFound, (await Pin("case", ManagerToken, $"\"{repOnly}\"")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await Pin("lead", RepToken, $"\"{repOnly}\"")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Pin("case", RepToken, "\"something else\"")).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Pin("case", RepToken, $"\"{repOnly}\"")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Send(HttpMethod.Delete, $"ListViews/v1/{repOnly}", RepToken)).StatusCode);
        Assert.Equal(JsonValueKind.Null, (await Default("case", RepToken)).ValueKind);
    }

    private Task<HttpResponseMessage> Pin(string entityType, string token, string viewKeyJson) =>
        Send(HttpMethod.Put, "ListViews/v1/default", token, $$"""{"entityType":"{{entityType}}","viewKey":{{viewKeyJson}}}""");

    private async Task<JsonElement> Default(string entityType, string token)
    {
        using var response = await Send(HttpMethod.Get, $"ListViews/v1/default/{entityType}", token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await Json(response)).GetProperty("viewKey");
    }

    private async Task<JsonElement> Find(string entityType, string token, Guid id)
    {
        using var response = await Send(HttpMethod.Post, "ListViews/v1/GetAll", token, $$"""{"entityType":"{{entityType}}"}""");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var all = await Json(response);
        var items = all.ValueKind == JsonValueKind.Array ? all : all.GetProperty("items");
        return items.EnumerateArray().Single(v => v.GetProperty("id").GetGuid() == id);
    }

    private static string[] Strings(JsonElement array) => array.EnumerateArray().Select(e => e.GetString()!).ToArray();

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement.Clone();
    }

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
