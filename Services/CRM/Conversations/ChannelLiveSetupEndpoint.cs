using System.Security.Cryptography;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Conversations.Email;
using CRM.Conversations.Meta;
using CRM.Data;
using CRM.Webhooks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Conversations
{
    public sealed record LiveSetupChannel(Guid Id, string Name, string? ExternalAccountId, string Status, DateTime? LastHealthCheckAt, string? LastError);

    /// <summary>
    /// One Meta product's callback: its path and full public URL, whether the app's secrets are set (and from which
    /// section; never their values), where replies go (Meta's Graph API, or a local mock), its channels and what the
    /// callback saw since the API started.
    /// </summary>
    public sealed record LiveSetupMeta(string Product, string ChannelType, string CallbackPath, string? CallbackUrl, bool Configured,
        string? SecretsFrom, IReadOnlyList<string> Missing, string GraphBaseUrl, bool GraphIsLocal, IReadOnlyList<LiveSetupChannel> Channels,
        MetaCallbackActivityView Activity);

    /// <summary>One Email channel: how it receives (IMAP polling, its webhook endpoint, or nothing yet) and its last IMAP read.</summary>
    public sealed record LiveSetupEmail(Guid Id, string Name, string? Mailbox, string Status, string Inbound, string? WebhookPath,
        EmailPollView? LastPoll);

    public sealed record LiveSetupView(string? PublicBaseUrl, IReadOnlyList<LiveSetupMeta> Meta, IReadOnlyList<LiveSetupEmail> Email,
        int EmailPollSeconds);

    /// <summary>The result of calling our own callback through the public address, as Meta would.</summary>
    public sealed record CallbackTestResult(bool Ok, string Url, int? Status, string Detail);

    /// <summary>
    /// Settings › Channels › Live setup, for the workspace's admins: what is needed to receive from the real Meta
    /// products and a real mailbox, and whether it works. Secrets are never returned: only whether they are set.
    /// <list type="bullet">
    /// <item><c>GET live-setup</c>: per Meta product (WhatsApp, Facebook, Instagram) and per Email channel;</item>
    /// <item><c>POST live-setup/{product}/test-callback</c>: GET {Webhooks:PublicBaseUrl}{callback}?hub.mode=subscribe
    /// &amp;hub.verify_token=…&amp;hub.challenge=… from the server itself (the token never reaches the browser): proves
    /// the tunnel, the route and the verify token in one step, as Meta's "Verify and save" will;</item>
    /// <item><c>POST {id}/poll-inbox</c>: reads an Email channel's mailbox now (IMAP).</item>
    /// </list>
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Channels/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Admin)]
    public class ChannelLiveSetupEndpoint : ServiceControllerBase
    {
        public const string SelfTestClient = "LiveSetupSelfTest";

        private static readonly (string Product, ChannelType Type, string Section)[] MetaProducts =
        {
            ("WhatsApp", ChannelType.WhatsApp, WhatsApp.WhatsAppOptions.SectionName),
            ("Facebook", ChannelType.Facebook, Facebook.FacebookOptions.SectionName),
            ("Instagram", ChannelType.Instagram, Instagram.InstagramOptions.SectionName),
        };

        private readonly ApplicationDbContext _db;
        private readonly ChannelProviderRegistry _providers;
        private readonly LiveChannelActivity _activity;
        private readonly IConfiguration _configuration;
        private readonly IServiceProvider _services;

        public ChannelLiveSetupEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, ChannelProviderRegistry providers,
            LiveChannelActivity activity, IConfiguration configuration, IServiceProvider services) : base(logger)
        {
            _db = db;
            _providers = providers;
            _activity = activity;
            _configuration = configuration;
            _services = services;
        }

        [HttpGet("live-setup")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, CancellationToken ct)
        {
            var publicBase = PublicBase();
            var accounts = await _db.Set<ChannelAccount>().AsNoTracking()
                .Where(a => a.ChannelType == ChannelType.WhatsApp || a.ChannelType == ChannelType.Facebook
                            || a.ChannelType == ChannelType.Instagram || a.ChannelType == ChannelType.Email)
                .OrderBy(a => a.Name)
                .ToListAsync(ct);

            var meta = MetaProducts.Select(p =>
            {
                var settings = Settings(p.Product);
                var path = ((IRoutedChannelProvider)_providers.For(p.Type)!).CallbackPath;
                var own = HasValue($"{p.Section}:AppSecret") && HasValue($"{p.Section}:VerifyToken");
                var missing = settings.IsConfigured ? Array.Empty<string>()
                    : new[] { $"{p.Section}:AppSecret", $"{p.Section}:VerifyToken" }.Where(k => !HasValue(k))
                        .Concat(p.Type == ChannelType.WhatsApp ? Array.Empty<string>() : new[] { "(or WhatsApp:AppSecret and WhatsApp:VerifyToken, the shared Meta app)" })
                        .ToArray();
                var graph = settings.GraphBaseUrl;
                return new LiveSetupMeta(p.Product, p.Type.ToString(), path, publicBase is null ? null : publicBase + path, settings.IsConfigured,
                    !settings.IsConfigured ? null : own ? p.Section : $"{WhatsApp.WhatsAppOptions.SectionName} (shared Meta app)",
                    missing, graph, IsLocal(graph),
                    accounts.Where(a => a.ChannelType == p.Type)
                        .Select(a => new LiveSetupChannel(a.Id, a.Name, a.ExternalAccountId, a.Status.ToString(), a.LastHealthCheckAt, a.LastError)).ToList(),
                    _activity.MetaView(p.Product));
            }).ToList();

            var protection = _services.GetRequiredService<IDataProtectionProvider>();
            var endpointIds = accounts.Where(a => a.WebhookEndpointId != null).Select(a => a.WebhookEndpointId!.Value).ToList();
            var email = accounts.Where(a => a.ChannelType == ChannelType.Email).Select(a =>
            {
                EmailImapSettings? imap = null;
                try { imap = EmailSmtpSettings.Parse(ChannelCredentials.Unprotect(protection, a.Credentials)).Settings?.Imap; }
                catch (CryptographicException) { }
                var webhookPath = a.WebhookEndpointId is { } endpoint ? $"/api/webhooks/{WebhookProviders.Email}/{endpoint}" : null;
                var inbound = imap is not null ? (webhookPath is null ? "IMAP" : "IMAP and webhook") : webhookPath is not null ? "Webhook" : "None";
                return new LiveSetupEmail(a.Id, a.Name, a.ExternalAccountId, a.Status.ToString(), inbound,
                    webhookPath is null ? null : (publicBase ?? string.Empty) + webhookPath, _activity.LastPoll(a.Id));
            }).ToList();

            return Results.Json(new LiveSetupView(publicBase, meta, email, 60));
        }

        [HttpPost("live-setup/{product}/test-callback")]
        public async System.Threading.Tasks.Task<IResult> TestCallback(string __tenant__, string product, CancellationToken ct)
        {
            var match = MetaProducts.FirstOrDefault(p => string.Equals(p.Product, product, StringComparison.OrdinalIgnoreCase));
            if (match.Product is null)
            {
                return Invalid("product", "Product must be WhatsApp, Facebook or Instagram.");
            }
            var publicBase = PublicBase();
            if (publicBase is null)
            {
                return Invalid("publicBaseUrl", "Set Webhooks:PublicBaseUrl to your tunnel's https address first (configure-real-channels.ps1), then restart the API.");
            }
            var settings = Settings(match.Product);
            if (!settings.IsConfigured)
            {
                return Invalid("product", $"{match.Product}'s Meta app secrets are not set: {match.Section}:AppSecret and {match.Section}:VerifyToken (or the WhatsApp ones).");
            }

            var path = ((IRoutedChannelProvider)_providers.For(match.Type)!).CallbackPath;
            var challenge = "selftest-" + Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant();
            var shownUrl = $"{publicBase}{path}?hub.mode=subscribe&hub.verify_token=…&hub.challenge={challenge}";
            var url = $"{publicBase}{path}?hub.mode=subscribe&hub.verify_token={Uri.EscapeDataString(settings.VerifyToken!)}&hub.challenge={challenge}";
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Add("ngrok-skip-browser-warning", "1"); // ngrok's free plan otherwise answers with a warning page
            try
            {
                using var response = await _services.GetRequiredService<IHttpClientFactory>().CreateClient(SelfTestClient).SendAsync(request, ct);
                var body = await response.Content.ReadAsStringAsync(ct);
                var status = (int)response.StatusCode;
                var result = status switch
                {
                    200 when body.Trim() == challenge => new CallbackTestResult(true, shownUrl, status,
                        "The tunnel reaches this API and the verify token matches. Meta's \"Verify and save\" will succeed with the same verify token."),
                    200 => new CallbackTestResult(false, shownUrl, status, "Something answered, but not this API's callback (the tunnel points elsewhere, or a proxy page answered)."),
                    403 => new CallbackTestResult(false, shownUrl, status, "An API answered but refused the verify token: the tunnel reaches a different API instance or configuration."),
                    404 => new CallbackTestResult(false, shownUrl, status, "Not found: the tunnel reaches a server without this callback (an API without the Meta secrets, or the wrong port)."),
                    502 or 503 or 504 => new CallbackTestResult(false, shownUrl, status, "The tunnel answered but cannot reach the API: is the tunnel pointed at http://localhost:5041 and the API running?"),
                    _ => new CallbackTestResult(false, shownUrl, status, $"Unexpected answer {status}."),
                };
                _logger.LogInformation("Live setup: {Product} callback test through {PublicBase}: {Status}", match.Product, publicBase, status);
                return Results.Json(result);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
            {
                return Results.Json(new CallbackTestResult(false, shownUrl, null,
                    ex is TaskCanceledException ? "No answer in time: is the tunnel running?" : "The public address cannot be reached: is the tunnel running, and is the address right?"));
            }
        }

        /// <summary>Reads an Email channel's mailbox now (it must have IMAP settings).</summary>
        [HttpPost("{id:guid}/poll-inbox")]
        public async System.Threading.Tasks.Task<IResult> PollInbox(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.Id == id, ct) is not { } account)
            {
                return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: $"No channel account {id}.");
            }
            if (account.ChannelType != ChannelType.Email)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "NotEmail", detail: "Only Email channels have a mailbox to read.");
            }
            var result = await _services.GetRequiredService<EmailInboxPoller>().PollAsync(account, ct);
            return Results.Json(result);
        }

        private IMetaGraphSettings Settings(string product) => product switch
        {
            "WhatsApp" => _services.GetRequiredService<IOptionsMonitor<WhatsApp.WhatsAppOptions>>().CurrentValue,
            "Facebook" => _services.GetRequiredService<IOptionsMonitor<Facebook.FacebookOptions>>().CurrentValue,
            _ => _services.GetRequiredService<IOptionsMonitor<Instagram.InstagramOptions>>().CurrentValue,
        };

        private bool HasValue(string key) => !string.IsNullOrEmpty(_configuration[key]);

        /// <summary>Webhooks:PublicBaseUrl without its trailing slash, when it is an absolute http(s) address.</summary>
        private string? PublicBase()
        {
            var value = _services.GetRequiredService<IOptionsMonitor<WebhookOptions>>().CurrentValue.PublicBaseUrl?.Trim().TrimEnd('/');
            return Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" ? value : null;
        }

        private static bool IsLocal(string url) =>
            Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.IsLoopback || uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase));

        private static IResult Invalid(string field, string message) =>
            Results.BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]> { [field] = new[] { message } }));
    }
}
