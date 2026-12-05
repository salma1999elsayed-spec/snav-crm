using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Convert Lead: the contact is created from the lead's first and last name (sent apart, or as the gateway's one
/// FullName line, which is split), and the web client's whole conversion — account, contact, opportunity, then the
/// conversion recorded on the lead — succeeds and links the records.
/// </summary>
public sealed class LeadConversionContactTests : IClassFixture<CrmApiFactory>
{
    private const string Dev = CrmApiFactory.DevTenant;
    private readonly CrmApiFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = Guid.NewGuid().ToString("N")[..8];
    private readonly string _phone = "02" + Random.Shared.Next(10_000_000, 99_999_999);

    public LeadConversionContactTests(CrmApiFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    private async Task<HttpResponseMessage> Post(string path, object body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{Dev}/CRM/{path}") { Content = JsonContent.Create(body) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token());
        return await _client.SendAsync(request);
    }

    private async Task<HttpResponseMessage> Put(string path, object body)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, $"/api/{Dev}/CRM/{path}") { Content = JsonContent.Create(body) };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token());
        return await _client.SendAsync(request);
    }

    /// <summary>200, else the server's answer in the failure.</summary>
    private static async Task Ok(HttpResponseMessage response) =>
        Assert.True(response.StatusCode == HttpStatusCode.OK, $"{(int)response.StatusCode} {response.RequestMessage?.RequestUri?.AbsolutePath}: {await response.Content.ReadAsStringAsync()}");

    private static async Task<Guid> IdOf(HttpResponseMessage response)
    {
        var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        return (body.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object ? data : body).GetProperty("id").GetGuid();
    }

    private async Task<Guid> NewAccount()
    {
        using var account = await Post("Accounts/v1", new { name = $"Conv {_run} {Guid.NewGuid():N}"[..24], phone = "01" + Random.Shared.Next(10_000_000, 99_999_999) });
        await Ok(account);
        return await IdOf(account);
    }

    private Task<(string? First, string? Last, string? Full)> Names(Guid contactId) => _api.WithDb(async db =>
    {
        var c = await db.Set<CRM.Models.Contact>().AsNoTracking().SingleAsync(x => x.Id == contactId);
        return (c.FirstName, c.LastName, c.FullName);
    });

    [Theory]
    [InlineData("Mary Ann", "Smith", null, "Mary Ann", "Smith")]
    [InlineData(null, null, "Mary Ann Smith", "Mary Ann", "Smith")]  // the gateway's request: one line, split
    [InlineData("", "", "Smith", null, "Smith")]                       // one word is a last name alone
    [InlineData(null, "Smith", null, null, "Smith")]                   // only the last name is required
    public async Task A_contact_is_created_from_its_two_names_or_one_full_name(string? first, string? last, string? full,
        string? storedFirst, string storedLast)
    {
        var accountId = await NewAccount();
        using var created = await Post("Contacts/v1", new { accountId, firstName = first, lastName = last, fullName = full, email = $"c.{Guid.NewGuid():N}@example.com" });
        await Ok(created);
        var (storedF, storedL, stored) = await Names(await IdOf(created));
        Assert.Equal(storedFirst, storedF);
        Assert.Equal(storedLast, storedL);
        Assert.Equal($"{storedFirst} {storedLast}".Trim(), stored);
    }

    [Fact]
    public async Task A_contact_with_no_name_at_all_is_refused_with_the_last_name_named()
    {
        var accountId = await NewAccount();
        using var refused = await Post("Contacts/v1", new { accountId, email = "nobody@example.com" });
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        var text = await refused.Content.ReadAsStringAsync();
        Assert.Contains("Last Name", text);
        Assert.DoesNotContain("The FirstName field is required", text);
    }

    [Fact]
    public async Task The_web_clients_conversion_creates_and_links_an_account_a_contact_and_an_opportunity()
    {
        // The lead, as the lead page has it.
        using var lead = await Post("Leads/v1", new { firstName = "Salma", lastName = $"Convert {_run}", company = $"Convert Co {_run}", email = $"conv.{_run}@example.com", phone = _phone });
        await Ok(lead);
        var leadId = await IdOf(lead);

        // 1. The account, 2. the contact (the names apart, and the full name as the client also sends it), 3. the deal.
        var accountId = await NewAccount();
        using var contact = await Post("Contacts/v1", new
        {
            accountId, firstName = "Salma", lastName = $"Convert {_run}", fullName = $"Salma Convert {_run}",
            email = $"conv.{_run}@example.com", phone = _phone,
        });
        await Ok(contact);
        var contactId = await IdOf(contact);
        var stage = await _api.WithDb(db => db.Set<CRM.Models.OpportunityStage>().Select(s => s.Id).FirstAsync());
        using var opportunity = await Post("Opportunitys/v1", new
        {
            description = $"Convert Co {_run}", accountId, opportunityStageId = stage, amount = 1000m, expectedCloseDate = DateTime.UtcNow.AddDays(30),
        });
        await Ok(opportunity);
        var opportunityId = await IdOf(opportunity);
        // The deal's name, sent as the screens send it (Description only), is its Name.
        Assert.Equal($"Convert Co {_run}", await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == opportunityId).Select(o => o.Name).SingleAsync()));
        // The converted lead's contact becomes the deal's primary contact role.
        using var role = await Post("OpportunityContactRoles/v1", new { opportunityId, contactId, role = "Decision Maker", isPrimary = true });
        await Ok(role);

        // 4. The conversion recorded on the lead, with the three records.
        using var converted = await Post("Leads/v1/ConvLeadToOpport", new { id = leadId, addContact = false, skipOpportunity = true, accountId, contactId, opportunityId });
        await Ok(converted);

        var stored = await _api.WithDb(db => db.Set<CRM.Models.Lead>().AsNoTracking().SingleAsync(l => l.Id == leadId));
        Assert.True(stored.IsConverted);
        Assert.Equal(opportunityId, stored.ConvertedOpportunityId);
        var (first, last, _) = await Names(contactId);
        Assert.Equal("Salma", first);
        Assert.Equal($"Convert {_run}", last);
        Assert.Equal(accountId, await _api.WithDb(db => db.Set<CRM.Models.Contact>().Where(c => c.Id == contactId).Select(c => c.AccountId).SingleAsync()));
        Assert.Equal(accountId, await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == opportunityId).Select(o => o.AccountId).SingleAsync()));
        Assert.True(await _api.WithDb(db => db.Set<CRM.Models.OpportunityContactRole>().AnyAsync(r => r.OpportunityId == opportunityId && r.ContactId == contactId && r.IsPrimary)));
        using (var roles = await Post("OpportunityContactRoles/v1/GetAll", new { opportunityId }))
        {
            await Ok(roles);
            Assert.Contains(contactId.ToString(), await roles.Content.ReadAsStringAsync());
        }

        // An edit that names the deal in Description only (Change Stage, the list's edits) keeps or renames it, never a 400.
        using (var edited = await Put("Opportunitys/v1", new { id = opportunityId, description = $"Convert Co {_run} renamed", opportunityStageId = stage }))
        {
            await Ok(edited);
        }
        Assert.Equal($"Convert Co {_run} renamed", await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == opportunityId).Select(o => o.Name).SingleAsync()));
        using (var stageOnly = await Put("Opportunitys/v1", new { id = opportunityId, opportunityStageId = stage }))
        {
            await Ok(stageOnly);
        }
        Assert.Equal($"Convert Co {_run} renamed", await _api.WithDb(db => db.Set<CRM.Models.Opportunity>().Where(o => o.Id == opportunityId).Select(o => o.Name).SingleAsync()));
    }
}
