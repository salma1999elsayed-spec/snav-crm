using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using BuildingBlocks.Tenancy;
using CRM.Auth;
using CRM.Conversations;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Webhooks
{
    /// <summary>The "Webhooks" section.</summary>
    public sealed class WebhookOptions
    {
        public const string SectionName = "Webhooks";

        /// <summary>How far the signed timestamp may be from now, either way (replay window).</summary>
        public int ToleranceSeconds { get; set; } = 300;

        /// <summary>Largest accepted body.</summary>
        public int MaxBodyBytes { get; set; } = 256 * 1024;

        /// <summary>Deliveries per minute per endpoint.</summary>
        public int PerMinutePerEndpoint { get; set; } = 600;

        /// <summary>
        /// The public HTTPS address the outside services reach this API at (a tunnel to localhost:5041 in local dev,
        /// e.g. https://abc.trycloudflare.com; the site in production). Only shown in Settings › Channels › Live setup
        /// (the full callback URLs) and used by its "Test through the tunnel"; nothing else depends on it.
        /// </summary>
        public string? PublicBaseUrl { get; set; }
    }

    /// <summary>
    /// The "generic" signature: <c>v1=</c> HMAC-SHA256 (hex) of "{timestamp}.{raw body}" with the endpoint's secret.
    /// A signature header may carry several comma-separated <c>v1=</c> values (while a sender rotates secrets).
    /// </summary>
    public static class WebhookSignature
    {
        public const string TimestampHeader = "X-Webhook-Timestamp";
        public const string SignatureHeader = "X-Webhook-Signature";
        public const string EventHeader = "X-Webhook-Event";

        public static string Compute(string secret, string timestamp, ReadOnlySpan<byte> body)
        {
            var signed = new byte[Encoding.ASCII.GetByteCount(timestamp) + 1 + body.Length];
            var n = Encoding.ASCII.GetBytes(timestamp, signed);
            signed[n] = (byte)'.';
            body.CopyTo(signed.AsSpan(n + 1));
            return Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), signed)).ToLowerInvariant();
        }

        /// <summary>The matching v1 value (lower-case hex), or null. Compared in constant time.</summary>
        public static string? Match(string header, string expected)
        {
            var expectedBytes = Encoding.ASCII.GetBytes(expected);
            foreach (var part in header.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (!part.StartsWith("v1=", StringComparison.Ordinal)) continue;
                var candidate = part[3..].ToLowerInvariant();
                if (candidate.Length == expected.Length && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(candidate), expectedBytes))
                {
                    return candidate;
                }
            }
            return null;
        }
    }

    /// <summary>
    /// <c>POST /api/webhooks/{provider}/{endpointId}</c>. Anonymous: the signature is the credential. In this order:
    /// <list type="number">
    /// <item>the endpoint must exist, be active and be for that provider (else 404, the same for every case);</item>
    /// <item>timestamp and signature headers present, timestamp within the tolerance, signature valid (else 401) — the
    /// raw body is read (size-capped) only to check the signature, never parsed;</item>
    /// <item>only then the endpoint's tenant: inactive → 403 TenantInactive;</item>
    /// <item>the delivery is recorded in that tenant (once: the same signed request again is 401 ReplayedDelivery).</item>
    /// </list>
    /// </summary>
    public static class WebhookReceiver
    {
        public const string RateLimitPolicy = "webhook";

        public static IServiceCollection AddCrmWebhooks(this IServiceCollection services, IConfiguration configuration)
        {
            services.AddOptions<WebhookOptions>()
                .Bind(configuration.GetSection(WebhookOptions.SectionName))
                .Validate(o => o.ToleranceSeconds is >= 30 and <= 3600 && o.MaxBodyBytes is > 0 and <= 10 * 1024 * 1024 && o.PerMinutePerEndpoint > 0,
                    $"{WebhookOptions.SectionName}: ToleranceSeconds 30-3600, MaxBodyBytes up to 10 MB, PerMinutePerEndpoint positive.")
                .ValidateOnStart();
            services.AddScoped<WebhookService>();
            services.Configure<RateLimiterOptions>(options => options.AddPolicy(RateLimitPolicy, http =>
                RateLimitPartition.GetFixedWindowLimiter(
                    http.Request.RouteValues["endpointId"]?.ToString() ?? "unknown",
                    _ => new FixedWindowRateLimiterOptions
                    {
                        PermitLimit = http.RequestServices.GetRequiredService<IOptions<WebhookOptions>>().Value.PerMinutePerEndpoint,
                        Window = TimeSpan.FromMinutes(1),
                        QueueLimit = 0,
                    })));
            return services;
        }

        public static void MapCrmWebhookReceiver(this WebApplication app)
        {
            app.MapPost("/api/webhooks/{provider}/{endpointId:guid}", ReceiveAsync)
                .AllowAnonymous()
                .RequireRateLimiting(RateLimitPolicy)
                .WithTags("Webhooks")
                .WithName("ReceiveWebhook")
                .WithDescription("Receives a signed webhook delivery for a registered endpoint.");
        }

        private static async System.Threading.Tasks.Task<IResult> ReceiveAsync(string provider, Guid endpointId, HttpContext http,
            AuthDbContext authDb, WebhookService webhooks, ITenantRegistry tenants, ITenantScope tenantScope,
            IServiceScopeFactory scopes, IOptions<WebhookOptions> options, ILoggerFactory loggers, ChannelProviderRegistry channels,
            CancellationToken ct)
        {
            var logger = loggers.CreateLogger(typeof(WebhookReceiver));
            var settings = options.Value;

            // 1. The registration (it holds the secret). Unknown, revoked and wrong-provider look the same.
            var endpoint = await authDb.WebhookEndpoints.AsNoTracking().FirstOrDefaultAsync(e => e.Id == endpointId, ct);
            if (endpoint is null || endpoint.RevokedAt is not null || !string.Equals(endpoint.Provider, provider, StringComparison.OrdinalIgnoreCase))
            {
                return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: "No such webhook endpoint.");
            }

            // 2. Signature and timestamp, before anything else is looked at: the channel provider's check for a channel
            // endpoint (the sandbox's is this same HMAC scheme), else the generic one.
            var channel = channels.ForWebhookProvider(endpoint.Provider);
            string secret;
            try
            {
                secret = webhooks.UnprotectSecret(endpoint);
            }
            catch (CryptographicException)
            {
                // Encrypted with a key the key ring no longer has (e.g. before keys were kept in the database).
                logger.LogError("Webhook {EndpointId}: its signing secret cannot be decrypted", endpointId);
                return Unauthorized("SecretUnreadable", "This endpoint's signing secret can no longer be read; register a new endpoint.");
            }
            var request = new WebhookRequestContext(http.Request, endpointId, secret, settings, logger);
            var verified = channel is not null
                ? await channel.VerifyWebhookAsync(request, ct)
                : await HmacWebhookVerification.VerifyAsync(request, ct);
            if (verified.Failure is not null)
            {
                return verified.Failure;
            }
            var (body, signature, signedAt) = (verified.Body, verified.DedupeKey, verified.SignedAt);

            // 3. Verified: now the tenant.
            var tenant = await tenants.FindAsync(endpoint.TenantId, ct);
            if (tenant?.IsActive != true)
            {
                return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "TenantInactive", detail: "The workspace is not active.");
            }

            // 4. Record it in the endpoint's tenant, once.
            var now = DateTime.UtcNow;
            var delivery = new WebhookDelivery
            {
                Id = Guid.NewGuid(),
                EndpointId = endpoint.Id,
                Provider = endpoint.Provider,
                EventType = Truncate(http.Request.Headers[WebhookSignature.EventHeader].ToString(), 100),
                ReceivedAt = now,
                SignedAt = signedAt,
                SignatureHash = signature,
                PayloadSha256 = Convert.ToHexString(SHA256.HashData(body)).ToLowerInvariant(),
                Payload = Encoding.UTF8.GetString(body),
                CreatedBy = "0",
            };
            using (tenantScope.Begin(tenant.Id))
            await using (var scope = scopes.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>();
                if (await db.Set<WebhookDelivery>().AnyAsync(d => d.EndpointId == endpoint.Id && d.SignatureHash == signature, ct))
                {
                    return Replayed(logger, endpointId);
                }
                db.Add(delivery);
                try
                {
                    await db.SaveChangesAsync(ct);
                }
                catch (DbUpdateException)
                {
                    if (await IsRecordedAsync(scopes, tenantScope, tenant.Id, endpoint.Id, signature, ct))
                    {
                        return Replayed(logger, endpointId); // the same request at the same moment (unique index)
                    }
                    throw;
                }
            }

            await authDb.WebhookEndpoints.Where(e => e.Id == endpoint.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(e => e.LastDeliveryAt, now).SetProperty(e => e.DeliveryCount, e => e.DeliveryCount + 1), ct);
            logger.LogInformation("Webhook {EndpointId}: delivery {DeliveryId} recorded for tenant {TenantId}", endpointId, delivery.Id, tenant.Id);

            // 5. A channel delivery is processed at once (a failure is kept on the delivery and retried by the sweep).
            // Not tied to the request: the sender hanging up does not stop it.
            var status = delivery.Status;
            if (channel is not null)
            {
                using (tenantScope.Begin(tenant.Id))
                await using (var scope = scopes.CreateAsyncScope())
                {
                    status = await scope.ServiceProvider.GetRequiredService<ChannelDeliveryProcessor>().ProcessAsync(delivery.Id, CancellationToken.None);
                }
            }
            return Results.Json(new { deliveryId = delivery.Id, status }, statusCode: StatusCodes.Status202Accepted);
        }

        private static async System.Threading.Tasks.Task<bool> IsRecordedAsync(IServiceScopeFactory scopes, ITenantScope tenantScope,
            string tenantId, Guid endpointId, string signature, CancellationToken ct)
        {
            using (tenantScope.Begin(tenantId))
            await using (var scope = scopes.CreateAsyncScope())
            {
                return await scope.ServiceProvider.GetRequiredService<CRM.Data.ApplicationDbContext>().Set<WebhookDelivery>()
                    .AnyAsync(d => d.EndpointId == endpointId && d.SignatureHash == signature, ct);
            }
        }

        private static IResult Replayed(ILogger logger, Guid endpointId)
        {
            logger.LogWarning("Webhook {EndpointId}: replayed delivery refused", endpointId);
            return Unauthorized("ReplayedDelivery", "This signed request was already received.");
        }

        private static IResult Unauthorized(string title, string detail) =>
            Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: title, detail: detail);

        private static string? Truncate(string value, int max) =>
            string.IsNullOrWhiteSpace(value) ? null : value.Trim().Length <= max ? value.Trim() : value.Trim()[..max];
    }

    /// <summary>A delivery to verify: the request (its raw body unread), the endpoint and its signing secret.</summary>
    public sealed record WebhookRequestContext(HttpRequest Request, Guid EndpointId, string Secret, WebhookOptions Options, ILogger Logger);

    /// <summary>
    /// A verified delivery (<see cref="Failure"/> null): its raw body, the key that makes it unique per endpoint
    /// (stored as WebhookDelivery.SignatureHash: 64 lower-case hex characters) and when it was signed (unix seconds).
    /// Otherwise the answer to send.
    /// </summary>
    public sealed record WebhookVerification(IResult? Failure, byte[] Body, string DedupeKey, long SignedAt)
    {
        public static WebhookVerification Refused(IResult failure) => new(failure, Array.Empty<byte>(), string.Empty, 0);
    }

    /// <summary>
    /// MyCRM's own scheme (<see cref="WebhookSignature"/>): timestamp and signature headers, the timestamp within the
    /// tolerance (401 otherwise), the body within the size cap (413), then the HMAC (401). Used for "generic" endpoints
    /// and by the sandbox channel provider.
    /// </summary>
    public static class HmacWebhookVerification
    {
        public static async System.Threading.Tasks.Task<WebhookVerification> VerifyAsync(WebhookRequestContext context, CancellationToken ct)
        {
            var (request, endpointId, secret, settings, logger) = context;
            var timestamp = request.Headers[WebhookSignature.TimestampHeader].ToString().Trim();
            var signatureHeader = request.Headers[WebhookSignature.SignatureHeader].ToString();
            if (timestamp.Length == 0 || string.IsNullOrWhiteSpace(signatureHeader))
            {
                return Refused("MissingSignature", $"{WebhookSignature.TimestampHeader} and {WebhookSignature.SignatureHeader} are required.");
            }
            if (!long.TryParse(timestamp, NumberStyles.None, CultureInfo.InvariantCulture, out var signedAt)
                || Math.Abs(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - signedAt) > settings.ToleranceSeconds)
            {
                logger.LogWarning("Webhook {EndpointId}: timestamp outside the {Tolerance}s window", endpointId, settings.ToleranceSeconds);
                return Refused("TimestampOutOfRange", $"The signed timestamp must be within {settings.ToleranceSeconds} seconds of now.");
            }

            var body = await ReadBodyAsync(request, settings.MaxBodyBytes, ct);
            if (body is null)
            {
                return WebhookVerification.Refused(Results.Problem(statusCode: StatusCodes.Status413PayloadTooLarge, title: "PayloadTooLarge",
                    detail: $"At most {settings.MaxBodyBytes} bytes."));
            }
            var signature = WebhookSignature.Match(signatureHeader, WebhookSignature.Compute(secret, timestamp, body));
            if (signature is null)
            {
                logger.LogWarning("Webhook {EndpointId}: invalid signature", endpointId);
                return Refused("InvalidSignature", "The signature does not match.");
            }
            return new WebhookVerification(null, body, signature, signedAt);
        }

        /// <summary>The raw body, or null when it is larger than <paramref name="max"/> bytes.</summary>
        public static async System.Threading.Tasks.Task<byte[]?> ReadBodyAsync(HttpRequest request, int max, CancellationToken ct)
        {
            if (request.ContentLength > max) return null;
            using var buffer = new MemoryStream();
            var chunk = new byte[8192];
            int read;
            while ((read = await request.Body.ReadAsync(chunk, ct)) > 0)
            {
                if (buffer.Length + read > max) return null;
                buffer.Write(chunk, 0, read);
            }
            return buffer.ToArray();
        }

        private static WebhookVerification Refused(string title, string detail) =>
            WebhookVerification.Refused(Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: title, detail: detail));
    }
}
