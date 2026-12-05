using CRM.Auth;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace MyCrm.IntegrationTests;

/// <summary>The API with Frontend:BaseUrl set (trailing slash on purpose).</summary>
public sealed class CrmApiFrontendUrlFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Frontend__BaseUrl"] = "https://app.example.com/",
    };
}

/// <summary>The API with an invalid Frontend:BaseUrl.</summary>
public sealed class CrmApiBadFrontendUrlFactory : CrmApiFactory
{
    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["Frontend__BaseUrl"] = "app.example.com/path?x=1",
    };
}

/// <summary>The links in account e-mails point at the client's /auth pages, with the user id and token escaped.</summary>
public sealed class AccountEmailLinkTests
{
    // Data-protection tokens are base64: '+', '/' and '=' must survive the query string.
    private const string Token = "CfDJ8+abc/def==";
    private const string UserId = "0d5e7a01-0000-4000-8000-000000000001";

    [Fact]
    public void Development_links_use_the_local_client_by_default()
    {
        using var api = new CrmApiFactory();
        var links = api.Services.GetRequiredService<AccountEmailLinks>();
        Assert.Equal(FrontendOptions.DevelopmentDefault, api.Services.GetRequiredService<IOptions<FrontendOptions>>().Value.BaseUrl);
        AssertLink(links.ConfirmEmail(UserId, Token), "http://localhost:4236/auth/confirm-email");
        AssertLink(links.AcceptInvite(UserId, Token), "http://localhost:4236/auth/accept-invite");
        AssertLink(links.ResetPassword(UserId, Token), "http://localhost:4236/auth/reset-password");
    }

    [Fact]
    public void A_configured_base_url_is_used()
    {
        using var api = new CrmApiFrontendUrlFactory();
        AssertLink(api.Services.GetRequiredService<AccountEmailLinks>().ResetPassword(UserId, Token), "https://app.example.com/auth/reset-password");
    }

    [Fact]
    public void An_invalid_base_url_stops_the_app_from_starting()
    {
        using var api = new CrmApiBadFrontendUrlFactory();
        var error = Assert.ThrowsAny<Exception>(() => api.Services.GetRequiredService<AccountEmailLinks>());
        Assert.Contains("Frontend:BaseUrl", error.ToString());
    }

    [Fact]
    public void Without_a_base_url_there_are_no_links()
    {
        var links = new AccountEmailLinks(Options.Create(new FrontendOptions()));
        Assert.Null(links.ConfirmEmail(UserId, Token));
    }

    private static void AssertLink(string? link, string page)
    {
        Assert.NotNull(link);
        var uri = new Uri(link!);
        Assert.Equal(page, uri.GetLeftPart(UriPartial.Path));
        var query = QueryHelpers.ParseQuery(uri.Query);
        Assert.Equal(UserId, query["userId"].ToString());
        Assert.Equal(Token, query["token"].ToString()); // round-trips intact
    }
}
