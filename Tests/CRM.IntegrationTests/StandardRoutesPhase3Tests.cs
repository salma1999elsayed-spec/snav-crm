using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// UI audit, phase 3 (sales): products, price books and entries, catalogs, deal products, quotes (SyncQuote), orders,
/// invoices, payments and contracts answer on their standard REST routes from the existing handlers, linked end to end,
/// and what they write is in the database.
/// </summary>
public sealed class StandardRoutesPhase3Tests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = Guid.NewGuid().ToString("N")[..10];

    public StandardRoutesPhase3Tests(CrmApiFactory api)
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

    /// <summary>Sends and expects 200; answers the JSON body.</summary>
    private async Task<JsonElement> Ok(HttpMethod method, string path, object? body)
    {
        using var response = await Send(method, path, body);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"{method} {path}: {(int)response.StatusCode} {text}");
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private static JsonElement[] Items(JsonElement body) => body.GetProperty("items").EnumerateArray().ToArray();

    private static Guid Id(JsonElement body) => body.GetProperty("id").GetGuid();

    /// <summary>A page filter as the client sends it (eq 0, in 3).</summary>
    private static object F(object value, int op = 0) => new { value = value.ToString(), conOp = op };

    private async Task<Guid> StandardBook()
    {
        var books = Items(await Ok(HttpMethod.Post, "PriceBooks/v1/all", new { }));
        var standard = books.FirstOrDefault(b => b.GetProperty("isStandard").GetBoolean());
        if (standard.ValueKind == JsonValueKind.Object) return Id(standard);
        return Id(await Ok(HttpMethod.Post, "PriceBooks/v1", new { name = "Standard Price Book", currency = "USD", isActive = true, isStandard = true }));
    }

    private async Task<Guid> Product(string? code = null) =>
        Id(await Ok(HttpMethod.Post, "Products/v1", new { name = $"P3 Product {_run} {Guid.NewGuid():N}"[..40], code = code ?? "", sku = "", isActive = true }));

    [Fact]
    public async Task A_product_code_is_unique_in_the_workspace_and_a_blank_code_is_none()
    {
        var code = $"P3-{_run}";
        var id = await Product(code);
        using (var again = await Send(HttpMethod.Post, "Products/v1", new { name = "Another", code, isActive = true }))
            Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        await Product("");
        await Product(" ");
        Assert.Equal(0, await _api.WithDb(db => db.Set<CRM.Models.Product>().CountAsync(p => p.Code == "" || p.Code == " ")));

        // An edit that leaves the code out keeps it; GET and page read the change back.
        await Ok(HttpMethod.Put, "Products/v1", new { id, name = $"P3 Renamed {_run}", sku = "SKU-9" });
        var read = await Ok(HttpMethod.Get, $"Products/v1/{id}", null);
        Assert.Equal(code, read.GetProperty("code").GetString());
        Assert.Equal("SKU-9", read.GetProperty("sku").GetString());
        var page = await Ok(HttpMethod.Post, "Products/v1/page", new { pageIndex = 1, pageSize = 10, search = $"P3 Renamed {_run}" });
        Assert.Contains(Items(page), p => Id(p) == id);
    }

    [Fact]
    public async Task A_product_sells_from_its_price_book_through_deal_quote_order_invoice_and_payment()
    {
        var book = await StandardBook();
        var productId = await Product($"P3C-{_run}");
        var entry = await Ok(HttpMethod.Post, "PricebookEntries/v1", new { priceBookId = book, productId, listPrice = 100, isActive = true });
        var entryId = Id(entry);
        Assert.False(string.IsNullOrEmpty(entry.GetProperty("productName").GetString()));
        var entries = await Ok(HttpMethod.Post, "PricebookEntries/v1/page", new { pageIndex = 1, pageSize = 10, filters = new { PriceBookId = F(book), ProductId = F(productId) } });
        Assert.Equal(entryId, Id(Assert.Single(Items(entries))));

        var accountId = Id(await Ok(HttpMethod.Post, "Accounts/v1", new { name = $"P3 Account {_run}" }));
        var stage = await _api.WithDb(db => db.Set<CRM.Models.OpportunityStage>().Select(s => s.Id).FirstAsync());
        var dealId = Id(await Ok(HttpMethod.Post, "Opportunitys/v1", new { description = $"P3 Deal {_run}", accountId, opportunityStageId = stage, expectedCloseDate = DateTime.UtcNow.AddDays(30) }));

        await Ok(HttpMethod.Post, "OpportunityProducts/v1", new { opportunityId = dealId, pricebookEntryId = entryId, quantity = 3, unitPrice = 100, discount = 0, description = "" });
        Assert.Equal(300m, await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == dealId).Select(o => o.Amount).SingleAsync()));
        Assert.Single(Items(await Ok(HttpMethod.Post, "OpportunityProducts/v1/GetAll", new { opportunityId = dealId })));

        var quoteId = Id(await Ok(HttpMethod.Post, "Quotes/v1", new { name = $"P3 Quote {_run}", opportunityId = dealId, status = "Draft", description = "" }));
        var lineId = Id(await Ok(HttpMethod.Post, "QuoteLineItems/v1", new { quoteId, pricebookEntryId = entryId, quantity = 2, unitPrice = 100, discount = 0 }));
        await Ok(HttpMethod.Put, "QuoteLineItems/v1", new { id = lineId, quantity = 2, unitPrice = 90, discount = 0 });
        var synced = await Ok(HttpMethod.Post, "Quotes/v1/SyncQuote", new { id = quoteId });
        Assert.True(synced.GetProperty("isSynced").GetBoolean());
        Assert.Single(Items(await Ok(HttpMethod.Post, "Quotes/v1/page", new { pageIndex = 1, pageSize = 6, filters = new { Id = F(quoteId, 3) } })));

        var orderId = Id(await Ok(HttpMethod.Post, "Orders/v1", new { orderNumber = $"P3-{_run}", accountId, opportunityId = dealId, contractId = "", quoteId, status = "Draft", orderDate = DateTime.UtcNow }));
        Assert.NotEmpty(Items(await Ok(HttpMethod.Post, "OrderLineItems/v1/GetAll", new { orderId })));
        await Ok(HttpMethod.Put, "Orders/v1", new { id = orderId, status = "Activated", orderDate = DateTime.UtcNow });
        Assert.Single(Items(await Ok(HttpMethod.Post, "Orders/v1/page", new { pageIndex = 1, pageSize = 6, filters = new { OpportunityId = F(dealId) } })));

        var invoice = await Ok(HttpMethod.Post, "Invoices/v1/GenerateInvoice", new { orderId });
        var invoiceId = Id(invoice);
        var total = await _api.WithDb(db => db.Set<CRM.Models.Invoice>().Where(i => i.Id == invoiceId).Select(i => i.TotalAmount).SingleAsync());
        Assert.True(total > 0);
        using (var twice = await Send(HttpMethod.Post, "Invoices/v1/GenerateInvoice", new { orderId }))
            Assert.Equal(HttpStatusCode.Conflict, twice.StatusCode);

        // A payment through the REST route is stored (it used to fail as an UPDATE of 0 rows) and pays the invoice.
        await Ok(HttpMethod.Post, "Payments/v1/RecordPayment", new { invoiceId, amount = total, paymentDate = DateTime.UtcNow, method = "Bank Transfer", reference = $"P3 {_run}" });
        Assert.Equal(1, await _api.WithDb(db => db.Set<CRM.Models.Payment>().CountAsync(p => p.InvoiceId == invoiceId)));
        Assert.Equal("Paid", (await Ok(HttpMethod.Get, $"Invoices/v1/{invoiceId}", null)).GetProperty("paymentStatus").GetString());
        Assert.Single(Items(await Ok(HttpMethod.Post, "Payments/v1/GetAll", new { invoiceId })));
        Assert.Single(Items(await Ok(HttpMethod.Post, "Invoices/v1/GetAll", new { orderId })));
    }

    [Fact]
    public async Task A_product_goes_into_a_category_of_a_catalog_and_the_counts_follow()
    {
        var productId = await Product();
        var catalogId = Id(await Ok(HttpMethod.Post, "Catalogs/v1", new { name = $"P3 Catalog {_run}", description = "", isActive = true, sortOrder = 0 }));
        var categoryId = Id(await Ok(HttpMethod.Post, "Categories/v1", new { name = $"P3 Category {_run}", catalogId, parentCategoryId = "", isActive = true, sortOrder = 0 }));
        var linkId = Id(await Ok(HttpMethod.Post, "ProductCategories/v1", new { productId, categoryId }));

        Assert.Equal(1, (await Ok(HttpMethod.Get, $"Categories/v1/{categoryId}", null)).GetProperty("productCount").GetInt32());
        Assert.Equal(1, (await Ok(HttpMethod.Get, $"Catalogs/v1/{catalogId}", null)).GetProperty("categoryCount").GetInt32());
        Assert.Single(Items(await Ok(HttpMethod.Post, "ProductCategories/v1/all", new { filters = new { ProductId = new { value = productId.ToString() } } })));

        await Ok(HttpMethod.Delete, $"ProductCategories/v1/{linkId}", null);
        await Ok(HttpMethod.Delete, $"Categories/v1/{categoryId}", null);
        await Ok(HttpMethod.Delete, $"Catalogs/v1/{catalogId}", null);
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Catalog>().AnyAsync(c => c.Id == catalogId)));
    }

    [Fact]
    public async Task A_contract_is_numbered_edited_listed_and_deleted_while_draft()
    {
        var accountId = Id(await Ok(HttpMethod.Post, "Accounts/v1", new { name = $"P3 Contract Co {_run}" }));
        var contract = await Ok(HttpMethod.Post, "Contracts/v1", new { accountId, startDate = DateTime.UtcNow, endDate = DateTime.UtcNow.AddMonths(12), status = "Draft", renewalTerms = "Annual", contractValue = 1000, description = "" });
        var id = Id(contract);
        Assert.StartsWith("CT-", contract.GetProperty("contractNumber").GetString());

        await Ok(HttpMethod.Put, "Contracts/v1", new { id, startDate = DateTime.UtcNow, endDate = DateTime.UtcNow.AddMonths(24), status = "Draft", renewalTerms = "Biennial", contractValue = 2000, description = "two years" });
        Assert.Equal(2000m, await _api.WithDb(db => db.Set<CRM.Models.Contract>().Where(c => c.Id == id).Select(c => c.ContractValue).SingleAsync()));
        Assert.Single(Items(await Ok(HttpMethod.Post, "Contracts/v1/GetAll", new { accountId })));

        await Ok(HttpMethod.Delete, $"Contracts/v1/{id}", null);
        Assert.False(await _api.WithDb(db => db.Set<CRM.Models.Contract>().AnyAsync(c => c.Id == id)));
    }
}
