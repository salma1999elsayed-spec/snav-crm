using System.Net;
using System.Net.Http.Headers;
using System.Text;
using CRM.Audit;
using CRM.Conversations;
using CRM.Webhooks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Dev auto sign-in on (DevAuth:AutoSignInUser = manager): requests without a token run as the manager, except webhook
/// deliveries, which stay anonymous.
/// </summary>
public sealed class DevAutoSignInTests : IClassFixture<CrmApiAutoSignInFactory>
{
    private static readonly string AccountsPage = $"/api/{CrmApiFactory.DevTenant}/CRM/Accounts/v1/page";

    private readonly CrmApiAutoSignInFactory _api;
    private readonly HttpClient _client;

    public DevAutoSignInTests(CrmApiAutoSignInFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    [Fact]
    public async Task No_token_runs_as_the_dev_user()
    {
        using var response = await Post(AccountsPage, token: null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("manager", Assert.Single(response.Headers.GetValues("X-Dev-Auto-SignIn")));
    }

    [Fact]
    public async Task Opt_out_header_stays_anonymous_and_gets_401()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, AccountsPage) { Content = PageBody() };
        request.Headers.Add("X-Dev-Anonymous", "true");

        using var response = await _client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task An_explicit_token_is_not_replaced()
    {
        using var invalid = await Post(AccountsPage, "not-a-jwt");
        Assert.Equal(HttpStatusCode.Unauthorized, invalid.StatusCode);
        Assert.False(invalid.Headers.Contains("X-Dev-Auto-SignIn"));

        using var foreign = await Post(AccountsPage, _api.Token(tenantId: CrmApiFactory.OtherTenant));
        Assert.Equal(HttpStatusCode.Forbidden, foreign.StatusCode);
    }

    [Fact]
    public async Task Webhook_deliveries_stay_anonymous_and_create_unassigned_conversations()
    {
        // An unknown endpoint: anonymous (no dev token added), answered by the receiver itself.
        using (var unknown = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/sandbox/{Guid.NewGuid()}") { Content = new StringContent("{}") })
        using (var response = await _client.SendAsync(unknown))
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.False(response.Headers.Contains("X-Dev-Auto-SignIn"));
        }

        // A signed sandbox delivery: processed with no user, so its conversation is unassigned and audited as no user.
        var (endpoint, secret) = await _api.WithServices(async sp =>
        {
            var (_, registered) = await sp.GetRequiredService<WebhookService>()
                .RegisterAsync(CrmApiFactory.DevTenant, "auto-signin-test", new RegisterWebhookRequest("t-autosignin", WebhookProviders.Sandbox), default);
            return (registered!.Endpoint.Id, registered.Secret);
        });
        var external = $"sbx-autosignin-{Guid.NewGuid():N}";
        var channel = await _api.WithDb(async db =>
        {
            var account = new ChannelAccount
            {
                Id = Guid.NewGuid(), ChannelType = ChannelType.Sandbox, Name = "t-autosignin", ExternalAccountId = external,
                WebhookEndpointId = endpoint, CreatedBy = "0",
            };
            db.Add(account);
            await db.SaveChangesAsync();
            return account.Id;
        });
        try
        {
            var payload = $$"""{"accountId":"{{external}}","messages":[{"id":"m1","threadId":"t1","from":{"handle":"+15550004004"},"text":"hi"}]}""";
            var timestamp = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
            using var delivery = new HttpRequestMessage(HttpMethod.Post, $"/api/webhooks/sandbox/{endpoint}")
            {
                Content = new StringContent(payload, Encoding.UTF8, "application/json"),
            };
            delivery.Headers.Add(WebhookSignature.TimestampHeader, timestamp);
            delivery.Headers.Add(WebhookSignature.SignatureHeader, "v1=" + WebhookSignature.Compute(secret, timestamp, Encoding.UTF8.GetBytes(payload)));
            using var response = await _client.SendAsync(delivery);

            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            Assert.False(response.Headers.Contains("X-Dev-Auto-SignIn"));
            var conversation = await _api.WithDb(db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.ChannelAccountId == channel));
            Assert.Null(conversation.OwnerId);
            var created = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
                .SingleAsync(a => a.EntityName == nameof(Conversation) && a.EntityId == conversation.Id.ToString()));
            Assert.Null(created.ActorId);
        }
        finally
        {
            await _api.WithDb(async db =>
            {
                db.RemoveRange(await db.Set<WebhookDelivery>().Where(d => d.EndpointId == endpoint).ToListAsync());
                db.RemoveRange(await db.Set<Conversation>().Where(c => c.ChannelAccountId == channel).ToListAsync()); // messages cascade
                await db.SaveChangesAsync();
                db.Remove(await db.Set<ChannelAccount>().SingleAsync(a => a.Id == channel));
                return await db.SaveChangesAsync();
            });
        }
    }

    [Fact]
    public async Task The_hub_signs_in_a_tokenless_request_but_keeps_a_query_string_token()
    {
        using (var tokenless = await _client.PostAsync($"/hubs/crm/negotiate?negotiateVersion=1&tenant={CrmApiFactory.DevTenant}", null))
        {
            Assert.Equal(HttpStatusCode.OK, tokenless.StatusCode);
            Assert.Equal("manager", Assert.Single(tokenless.Headers.GetValues("X-Dev-Auto-SignIn")));
        }
        // Its own token (a WebSocket's): not replaced by the dev user's, so an invalid one stays invalid.
        using var own = await _client.PostAsync($"/hubs/crm/negotiate?negotiateVersion=1&tenant={CrmApiFactory.DevTenant}&access_token=not-a-jwt", null);
        Assert.Equal(HttpStatusCode.Unauthorized, own.StatusCode);
        Assert.False(own.Headers.Contains("X-Dev-Auto-SignIn"));
    }

    private async Task<HttpResponseMessage> Post(string path, string? token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = PageBody() };
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        return await _client.SendAsync(request);
    }

    private static StringContent PageBody() => new("""{"pageIndex":1,"pageSize":10}""", Encoding.UTF8, "application/json");
}
