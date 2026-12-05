using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using BuildingBlocks.Tenancy;
using CRM.Data;
using CRM.Webhooks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Conversations.Meta
{
    /// <summary>A Meta app's webhook secrets (WhatsApp, Instagram): both required, else its callback answers 404.</summary>
    public interface IMetaAppSettings
    {
        string? AppSecret { get; }

        string? VerifyToken { get; }

        bool IsConfigured => !string.IsNullOrEmpty(AppSecret) && !string.IsNullOrEmpty(VerifyToken);
    }

    /// <summary>Meta's webhook signature: <c>X-Hub-Signature-256: sha256=&lt;hex HMAC-SHA256(app secret, raw body)&gt;</c>.</summary>
    public static class MetaSignature
    {
        public const string Header = "X-Hub-Signature-256";
        private const string Prefix = "sha256=";

        public static string Compute(string appSecret, ReadOnlySpan<byte> body) =>
            Prefix + Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(appSecret), body)).ToLowerInvariant();

        /// <summary>The signature's hex (lower case) when it matches, else null. Compared in constant time.</summary>
        public static string? Match(string header, string appSecret, ReadOnlySpan<byte> body)
        {
            var value = header.Trim();
            if (!value.StartsWith(Prefix, StringComparison.OrdinalIgnoreCase)) return null;
            var given = Encoding.ASCII.GetBytes(value[Prefix.Length..].ToLowerInvariant());
            var expected = Encoding.ASCII.GetBytes(Compute(appSecret, body)[Prefix.Length..]);
            return given.Length == expected.Length && CryptographicOperations.FixedTimeEquals(given, expected)
                ? Encoding.ASCII.GetString(expected)
                : null;
        }

        /// <summary>
        /// The signature with <see cref="WebhookRequestContext.Secret"/> (the app secret): 401 when the header is missing
        /// or does not match, 413 over the size cap. The dedupe key is the signature (Meta signs a retried delivery the
        /// same way); Meta's signature has no timestamp, so SignedAt is when it arrived.
        /// </summary>
        public static async System.Threading.Tasks.Task<WebhookVerification> VerifyAsync(WebhookRequestContext context, string product,
            CancellationToken ct)
        {
            var (request, _, secret, settings, logger) = context;
            var header = request.Headers[Header].ToString();
            if (string.IsNullOrWhiteSpace(header))
            {
                return Refused("MissingSignature", $"{Header} is required.");
            }
            var body = await HmacWebhookVerification.ReadBodyAsync(request, settings.MaxBodyBytes, ct);
            if (body is null)
            {
                return WebhookVerification.Refused(Results.Problem(statusCode: StatusCodes.Status413PayloadTooLarge, title: "PayloadTooLarge",
                    detail: $"At most {settings.MaxBodyBytes} bytes."));
            }
            if (Match(header, secret, body) is not { } signature)
            {
                logger.LogWarning("{Product} webhook: invalid signature", product);
                return Refused("InvalidSignature", "The signature does not match.");
            }
            return new WebhookVerification(null, body, signature, DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        }

        private static WebhookVerification Refused(string title, string detail) =>
            WebhookVerification.Refused(Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: title, detail: detail));
    }

    /// <summary>The Graph API's error object: <c>{ "error": { "message", "code", "error_subcode", "error_data": { "details" } } }</c>.</summary>
    public sealed record MetaGraphError(string? Message, int? Code, int? Subcode, string? Details)
    {
        /// <summary>Graph codes worth another try: throttling and temporary failures (WhatsApp and Instagram).</summary>
        private static readonly HashSet<int> RetryableCodes = new() { 1, 2, 4, 17, 32, 341, 613, 80007, 130429, 131000, 131016, 131056, 133004 };

        public static MetaGraphError Of(string body)
        {
            try
            {
                using var document = JsonDocument.Parse(body);
                if (document.RootElement.ValueKind == JsonValueKind.Object && document.RootElement.TryGetProperty("error", out var error)
                    && error.ValueKind == JsonValueKind.Object)
                {
                    int? Int(string name) => error.TryGetProperty(name, out var v) && v.TryGetInt32(out var n) ? n : null;
                    var details = error.TryGetProperty("error_data", out var data) && data.ValueKind == JsonValueKind.Object
                        ? Text(data, "details")
                        : null;
                    return new MetaGraphError(Text(error, "message"), Int("code"), Int("error_subcode"), details);
                }
            }
            catch (JsonException)
            {
            }
            return new MetaGraphError(null, null, null, null);
        }

        /// <summary>429, 5xx and throttling / temporary codes: retried. Any other refusal (4xx): not.</summary>
        public bool IsRetryable(HttpStatusCode status) =>
            status == HttpStatusCode.TooManyRequests || (int)status >= 500 || (Code is { } c && RetryableCodes.Contains(c));

        /// <summary>"{product} refused it: {message} — {details} (code N)." (the text is never in it).</summary>
        public string Describe(string product, HttpStatusCode status)
        {
            var text = new StringBuilder($"{product} refused it");
            text.Append(Message is null ? $" (HTTP {(int)status})" : $": {Message}");
            if (Details is not null && Details != Message) text.Append($" — {Details}");
            if (Code is not null) text.Append(Subcode is null ? $" (code {Code})" : $" (code {Code}/{Subcode})");
            return text.Append('.').ToString();
        }

        private static string? Text(JsonElement parent, string name) =>
            parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString())
                ? value.GetString()!.Trim()
                : null;
    }

    /// <summary>One Graph API call: the answer, or why there is none (unreachable, timed out). Tokens and text are never logged.</summary>
    public static class MetaGraph
    {
        public static async System.Threading.Tasks.Task<(HttpStatusCode Status, string Body, string? Failure)> SendAsync(HttpClient client,
            HttpRequestMessage request, string product, ILogger logger, CancellationToken ct)
        {
            try
            {
                using var response = await client.SendAsync(request, ct);
                return (response.StatusCode, await response.Content.ReadAsStringAsync(ct), null);
            }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested)
            {
                return (default, string.Empty, $"{product} did not answer in time.");
            }
            catch (HttpRequestException ex)
            {
                logger.LogWarning("{Product} Graph API unreachable: {Error}", product, ex.Message);
                return (default, string.Empty, $"{product} could not be reached.");
            }
        }

        /// <summary>A Graph base URL, API version and time-out as the options validation accepts them.</summary>
        public static bool ValidGraph(string? baseUrl, string? version, int timeoutSeconds) =>
            Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http"
            && Regex.IsMatch(version ?? string.Empty, @"^v\d{1,3}\.\d{1,2}$") && timeoutSeconds is >= 1 and <= 120;
    }

    /// <summary>
    /// A Meta app's callback, one for every workspace (anonymous: the verify token and the signature are the
    /// credentials; 404 until the app's AppSecret and VerifyToken are set). Used by WhatsApp and Instagram.
    /// <list type="bullet">
    /// <item><c>GET {path}?hub.mode=subscribe&amp;hub.verify_token=…&amp;hub.challenge=…</c>: the challenge back as text
    /// when the token matches (constant time), else 403;</item>
    /// <item><c>POST {path}</c>: <c>X-Hub-Signature-256</c> checked before the body is read as JSON (401), then the
    /// provider splits the delivery by its account id (<see cref="IRoutedChannelProvider.Route"/>). Each id is looked up
    /// across workspaces (the one Connected channel account of that type with that ExternalAccountId: a unique index)
    /// and its part is recorded as a WebhookDelivery in that account's workspace (never one the payload names), then
    /// processed at once. An id no connected channel has, an inactive workspace, a part with nothing to store, or a part
    /// already recorded (Meta retries with the same signature) is acknowledged and dropped. Meta gets 200 whenever the
    /// signature is valid, so it does not retry or disable the callback over an account MyCRM does not serve.</item>
    /// </list>
    /// </summary>
    public static class MetaCallback
    {
        private static readonly Regex ChallengePattern = new(@"^[A-Za-z0-9._\-]{1,256}$", RegexOptions.CultureInvariant);

        public static void MapMetaCallbacks(this WebApplication app)
        {
            Map<WhatsApp.WhatsAppChannelProvider, WhatsApp.WhatsAppOptions>(app, "WhatsApp");
            Map<Instagram.InstagramChannelProvider, Instagram.InstagramOptions>(app, "Instagram");
            Map<Facebook.FacebookChannelProvider, Facebook.FacebookOptions>(app, "Facebook");
        }

        private static void Map<TProvider, TOptions>(WebApplication app, string product)
            where TProvider : IRoutedChannelProvider
            where TOptions : class, IMetaAppSettings
        {
            var path = app.Services.GetRequiredService<TProvider>().CallbackPath;
            app.MapGet(path, (HttpRequest request, IOptionsMonitor<TOptions> options, ILoggerFactory loggers) =>
                    Verify(request, options.CurrentValue, product, loggers))
                .AllowAnonymous()
                .RequireRateLimiting(WebhookReceiver.RateLimitPolicy)
                .WithTags("Webhooks")
                .WithName($"Verify{product}Webhook")
                .WithDescription($"Meta's callback verification for {product}.");
            app.MapPost(path, (HttpContext http, TProvider provider, IOptionsMonitor<TOptions> options, IOptions<WebhookOptions> webhookOptions,
                        ApplicationDbContext db, ITenantRegistry tenants, ITenantScope tenantScope, IServiceScopeFactory scopes, ILoggerFactory loggers,
                        CancellationToken ct) =>
                    ReceiveAsync(http, provider, options.CurrentValue, product, webhookOptions.Value, db, tenants, tenantScope, scopes, loggers, ct))
                .AllowAnonymous()
                .RequireRateLimiting(WebhookReceiver.RateLimitPolicy)
                .WithTags("Webhooks")
                .WithName($"Receive{product}Webhook")
                .WithDescription($"Receives a signed {product} delivery and routes it by account id.");
        }

        private static IResult Verify(HttpRequest request, IMetaAppSettings settings, string product, ILoggerFactory loggers)
        {
            if (!settings.IsConfigured) return NotConfigured();
            var mode = request.Query["hub.mode"].ToString();
            var token = request.Query["hub.verify_token"].ToString();
            var challenge = request.Query["hub.challenge"].ToString();
            if (mode != "subscribe" || !SameSecret(token, settings.VerifyToken!))
            {
                loggers.CreateLogger(typeof(MetaCallback)).LogWarning("{Product} webhook: verification refused", product);
                request.HttpContext.RequestServices.GetService<LiveChannelActivity>()?.Verification(product, ok: false);
                return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "VerificationFailed",
                    detail: "hub.mode must be \"subscribe\" and hub.verify_token must match.");
            }
            if (!ChallengePattern.IsMatch(challenge))
            {
                return Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: "InvalidChallenge",
                    detail: "hub.challenge is required (letters, digits, '.', '_' or '-', at most 256).");
            }
            request.HttpContext.RequestServices.GetService<LiveChannelActivity>()?.Verification(product, ok: true);
            return Results.Text(challenge, "text/plain", Encoding.UTF8);
        }

        private static async System.Threading.Tasks.Task<IResult> ReceiveAsync(HttpContext http, IRoutedChannelProvider provider,
            IMetaAppSettings settings, string product, WebhookOptions webhookOptions, ApplicationDbContext db, ITenantRegistry tenants,
            ITenantScope tenantScope, IServiceScopeFactory scopes, ILoggerFactory loggers, CancellationToken ct)
        {
            var logger = loggers.CreateLogger(typeof(MetaCallback));
            if (!settings.IsConfigured) return NotConfigured();

            // 1. Meta's signature, before anything else is read.
            var activity = http.RequestServices.GetService<LiveChannelActivity>();
            var verified = await provider.VerifyWebhookAsync(new WebhookRequestContext(http.Request, Guid.Empty, settings.AppSecret!, webhookOptions, logger), ct);
            if (verified.Failure is not null)
            {
                activity?.Refused(product, (verified.Failure as IStatusCodeHttpResult)?.StatusCode == StatusCodes.Status401Unauthorized
                    ? "Signature missing or wrong (check the app secret)" : "Refused before reading");
                return verified.Failure;
            }

            // 2. Split by account id.
            IReadOnlyList<RoutedPayload> parts;
            try
            {
                parts = provider.Route(Encoding.UTF8.GetString(verified.Body));
            }
            catch (ChannelPayloadException ex)
            {
                logger.LogWarning("{Product} webhook: unreadable delivery: {Reason}", product, ex.Message);
                activity?.Refused(product, "Unreadable delivery: " + ex.Message);
                return Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: "PayloadInvalid", detail: ex.Message);
            }

            // 3. Each id's channel account, in any workspace (the tenant filter is off for this lookup only; at most one
            // connected account per id and type, by the unique index).
            var type = provider.ChannelType;
            var ids = parts.Select(p => p.AccountId).Distinct().ToList();
            var accounts = ids.Count == 0
                ? new Dictionary<string, (Guid Id, string TenantId)>()
                : (await db.Set<ChannelAccount>().IgnoreQueryFilters().AsNoTracking()
                    .Where(a => a.ChannelType == type && a.Status == ChannelAccountStatus.Connected
                                && a.ExternalAccountId != null && ids.Contains(a.ExternalAccountId))
                    .Select(a => new { a.Id, a.TenantId, a.ExternalAccountId })
                    .ToListAsync(ct))
                .ToDictionary(a => a.ExternalAccountId!, a => (a.Id, a.TenantId), StringComparer.Ordinal);

            int recorded = 0, duplicates = 0, unrouted = 0, ignored = 0;
            string? lastUnrouted = null;
            foreach (var part in parts)
            {
                if (!part.HasMessages)
                {
                    ignored++; // nothing to store (status events, read receipts, echoes)
                    continue;
                }
                if (!accounts.TryGetValue(part.AccountId, out var account))
                {
                    unrouted++;
                    lastUnrouted = part.AccountId;
                    logger.LogWarning("{Product} webhook: no connected channel for account id {AccountId}", product, part.AccountId);
                    continue;
                }
                var tenant = await tenants.FindAsync(account.TenantId, ct);
                if (tenant?.IsActive != true)
                {
                    ignored++;
                    logger.LogWarning("{Product} webhook: channel {ChannelAccountId}'s workspace is not active", product, account.Id);
                    continue;
                }

                var body = Encoding.UTF8.GetBytes(part.Payload);
                var delivery = new WebhookDelivery
                {
                    Id = Guid.NewGuid(),
                    EndpointId = account.Id,
                    Provider = provider.WebhookProvider,
                    EventType = "messages",
                    ReceivedAt = DateTime.UtcNow,
                    SignedAt = verified.SignedAt,
                    // Meta signs a retried delivery the same way: one row per signature and account.
                    SignatureHash = Sha256Hex(Encoding.UTF8.GetBytes($"{verified.DedupeKey}:{part.AccountId}")),
                    PayloadSha256 = Sha256Hex(body),
                    Payload = part.Payload,
                    CreatedBy = "0",
                };
                if (!await RecordAsync(scopes, tenantScope, tenant.Id, delivery, ct))
                {
                    duplicates++;
                    continue;
                }
                recorded++;
                logger.LogInformation("{Product} webhook: delivery {DeliveryId} recorded for channel {ChannelAccountId} (tenant {TenantId})",
                    product, delivery.Id, account.Id, tenant.Id);

                // Processed at once, not tied to the request (a failure stays on the delivery for the retry sweep).
                using (tenantScope.Begin(tenant.Id))
                await using (var scope = scopes.CreateAsyncScope())
                {
                    await scope.ServiceProvider.GetRequiredService<ChannelDeliveryProcessor>().ProcessAsync(delivery.Id, CancellationToken.None);
                }
            }
            activity?.Delivered(product, recorded, duplicates, unrouted, ignored, lastUnrouted);
            return Results.Json(new { recorded, duplicates, unrouted, ignored });
        }

        /// <summary>Records the delivery in its tenant; false when that signature and account were recorded before.</summary>
        private static async System.Threading.Tasks.Task<bool> RecordAsync(IServiceScopeFactory scopes, ITenantScope tenantScope, string tenantId,
            WebhookDelivery delivery, CancellationToken ct)
        {
            using (tenantScope.Begin(tenantId))
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                if (await Exists(db, delivery, ct)) return false;
                db.Add(delivery);
                try
                {
                    await db.SaveChangesAsync(ct);
                    return true;
                }
                catch (DbUpdateException)
                {
                    // The same delivery at the same moment (the unique index)?
                    await using var again = scopes.CreateAsyncScope();
                    if (await Exists(again.ServiceProvider.GetRequiredService<ApplicationDbContext>(), delivery, ct)) return false;
                    throw;
                }
            }
        }

        private static System.Threading.Tasks.Task<bool> Exists(ApplicationDbContext db, WebhookDelivery delivery, CancellationToken ct) =>
            db.Set<WebhookDelivery>().AnyAsync(d => d.EndpointId == delivery.EndpointId && d.SignatureHash == delivery.SignatureHash, ct);

        /// <summary>Equal secrets, in time that does not depend on where they differ (or on their lengths).</summary>
        private static bool SameSecret(string given, string expected) =>
            CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(given)), SHA256.HashData(Encoding.UTF8.GetBytes(expected)));

        private static string Sha256Hex(byte[] data) => Convert.ToHexString(SHA256.HashData(data)).ToLowerInvariant();

        private static IResult NotConfigured() =>
            Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: "No such webhook endpoint.");
    }
}
