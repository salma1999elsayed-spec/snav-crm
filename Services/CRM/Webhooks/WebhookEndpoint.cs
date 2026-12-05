using System.Security.Cryptography;
using BuildingBlocks.Core.Model;
using BuildingBlocks.Persistence.EfConfig;
using CRM.Auth;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Webhooks
{
    /// <summary>
    /// A registered webhook endpoint (table auth.WebhookEndpoints): where one provider sends events for one tenant,
    /// at <c>/api/webhooks/{provider}/{id}</c>. Its signing secret is kept encrypted (ASP.NET Core data protection),
    /// because checking an HMAC needs the secret itself; it is shown once, when the endpoint is registered.
    /// </summary>
    public class WebhookEndpoint
    {
        /// <summary>The endpoint id in the URL (random, not guessable).</summary>
        public Guid Id { get; set; }

        public string TenantId { get; set; } = string.Empty;

        public string Name { get; set; } = string.Empty;

        /// <summary>One of <see cref="WebhookProviders.All"/>; the URL's provider must match.</summary>
        public string Provider { get; set; } = string.Empty;

        /// <summary>The signing secret, encrypted with the <see cref="WebhookService.SecretPurpose"/> protector.</summary>
        public string ProtectedSecret { get; set; } = string.Empty;

        /// <summary>The secret's first characters ("whsec_ab12"), to tell secrets apart in lists.</summary>
        public string SecretHint { get; set; } = string.Empty;

        public string CreatedByUserId { get; set; } = string.Empty;

        public DateTime CreatedAt { get; set; }

        public DateTime? RevokedAt { get; set; }

        public string? RevokedByUserId { get; set; }

        public DateTime? LastDeliveryAt { get; set; }

        public int DeliveryCount { get; set; }
    }

    /// <summary>
    /// A delivery accepted on an endpoint (table CRM.WebhookDelivery, owned by the endpoint's tenant). The raw body is
    /// kept as received; <see cref="SignatureHash"/> (the verified signature) is unique per endpoint, so the same
    /// signed request is accepted only once.
    /// </summary>
    public record WebhookDelivery : Aggregate<Guid>
    {
        public Guid EndpointId { get; set; }

        public string Provider { get; set; } = string.Empty;

        public string? EventType { get; set; }

        public DateTime ReceivedAt { get; set; }

        /// <summary>The sender's timestamp (unix seconds) the signature covers.</summary>
        public long SignedAt { get; set; }

        public string SignatureHash { get; set; } = string.Empty;

        public string PayloadSha256 { get; set; } = string.Empty;

        public string Payload { get; set; } = string.Empty;

        /// <summary>
        /// <see cref="WebhookDeliveryStatus"/>. Generic deliveries stay Received; channel deliveries become Processed,
        /// Failed (retried by the sweep) or Rejected (not retried: nothing a retry could change).
        /// </summary>
        public string Status { get; set; } = WebhookDeliveryStatus.Received;

        /// <summary>Why the last processing failed, or why it was rejected.</summary>
        public string? Error { get; set; }

        /// <summary>How many times processing ran.</summary>
        public int Attempts { get; set; }

        public DateTime? ProcessedAt { get; set; }
    }

    public static class WebhookDeliveryStatus
    {
        public const string Received = "Received";
        public const string Processed = "Processed";
        public const string Failed = "Failed";
        public const string Rejected = "Rejected";
        public const int ErrorMaxLength = 1000;
    }

    public sealed class WebhookDeliveryConfiguration : DomainEfConfigBase<WebhookDelivery>
    {
        public override void Configure(EntityTypeBuilder<WebhookDelivery> entity)
        {
            base.Configure(entity);
            entity.ToTable("WebhookDelivery");
            entity.Property(d => d.Provider).IsRequired().HasMaxLength(32);
            entity.Property(d => d.EventType).HasMaxLength(100);
            entity.Property(d => d.SignatureHash).IsRequired().HasMaxLength(64).IsFixedLength();
            entity.HasIndex(d => new { d.EndpointId, d.SignatureHash }).IsUnique();
            entity.Property(d => d.PayloadSha256).IsRequired().HasMaxLength(64).IsFixedLength();
            entity.Property(d => d.Payload).IsRequired();
            entity.Property(d => d.Status).IsRequired().HasMaxLength(32);
            entity.Property(d => d.Error).HasMaxLength(WebhookDeliveryStatus.ErrorMaxLength);
            entity.Property(d => d.Attempts).HasDefaultValue(0);
            // The retry sweep: channel deliveries not processed yet, or failed.
            entity.HasIndex(d => new { d.TenantId, d.Status, d.ReceivedAt })
                .HasFilter("[Status] IN ('Received', 'Failed')")
                .HasDatabaseName("IX_WebhookDelivery_TenantId_Pending");
        }
    }

    public static class WebhookProviders
    {
        /// <summary>
        /// MyCRM's own signature scheme: <c>X-Webhook-Timestamp</c> (unix seconds) and <c>X-Webhook-Signature:
        /// v1=&lt;hex HMAC-SHA256(secret, "{timestamp}.{raw body}")&gt;</c>.
        /// </summary>
        public const string Generic = "generic";

        /// <summary>
        /// The sandbox channel (CRM.Conversations.SandboxChannelProvider): the generic signature, and a payload of
        /// test messages that become conversations of the ChannelAccount linked to the endpoint.
        /// </summary>
        public const string Sandbox = "sandbox";

        /// <summary>
        /// WhatsApp Cloud API deliveries (CRM.Conversations.WhatsApp): they come to the Meta app's one callback,
        /// /api/webhooks/whatsapp, and are routed by phone number id, so no workspace endpoint is registered for them
        /// (not in <see cref="All"/>).
        /// </summary>
        public const string WhatsApp = "whatsapp";

        /// <summary>
        /// Instagram messaging (CRM.Conversations.Instagram): the Meta app's callback /api/webhooks/instagram, routed by
        /// the receiving Instagram account id; no workspace endpoint (not in <see cref="All"/>).
        /// </summary>
        public const string Instagram = "instagram";

        /// <summary>
        /// Facebook Messenger (CRM.Conversations.Facebook): the Meta app's callback /api/webhooks/facebook, routed by the
        /// receiving Page id; no workspace endpoint (not in <see cref="All"/>).
        /// </summary>
        public const string Facebook = "facebook";

        /// <summary>
        /// E-mail (CRM.Conversations.Email.EmailChannelProvider): the mail service's inbound-parse hook, signed with
        /// the generic signature, posting one normalized e-mail per delivery to the Email channel linked to the endpoint.
        /// </summary>
        public const string Email = "email";

        /// <summary>
        /// LinkedIn (CRM.Conversations.LinkedIn.LinkedInChannelProvider): messages and Lead Gen form submissions for the
        /// LinkedIn channel linked to the endpoint, signed with the generic signature or LinkedIn's X-LI-Signature.
        /// </summary>
        public const string LinkedIn = "linkedin";

        /// <summary>The providers a workspace endpoint can be registered for.</summary>
        public static readonly IReadOnlyList<string> All = new[] { Generic, Sandbox, Email, LinkedIn };
    }

    public sealed record RegisterWebhookRequest(string? Name, string? Provider);

    public sealed record WebhookEndpointView(Guid Id, string Name, string Provider, string Url, string SecretHint,
        string CreatedByUserId, DateTime CreatedAt, DateTime? RevokedAt, DateTime? LastDeliveryAt, int DeliveryCount, string Status)
    {
        public static WebhookEndpointView Of(WebhookEndpoint e) => new(e.Id, e.Name, e.Provider, WebhookService.PathOf(e), e.SecretHint,
            e.CreatedByUserId, e.CreatedAt, e.RevokedAt, e.LastDeliveryAt, e.DeliveryCount, e.RevokedAt is null ? "Active" : "Revoked");
    }

    /// <summary>A new endpoint and, this once, its signing secret.</summary>
    public sealed record RegisteredWebhook(WebhookEndpointView Endpoint, string Secret);

    /// <summary>Registering, listing and revoking a tenant's webhook endpoints; protecting their secrets.</summary>
    public sealed class WebhookService
    {
        public const string SecretPurpose = "MyCRM.Webhooks.Secret.v1";
        public const string SecretPrefix = "whsec_";

        private readonly AuthDbContext _db;
        private readonly IDataProtector _protector;

        public WebhookService(AuthDbContext db, IDataProtectionProvider protection)
        {
            _db = db;
            _protector = protection.CreateProtector(SecretPurpose);
        }

        public static string PathOf(WebhookEndpoint e) => $"/api/webhooks/{e.Provider}/{e.Id}";

        public async System.Threading.Tasks.Task<(IDictionary<string, string[]>? Errors, RegisteredWebhook? Registered)> RegisterAsync(
            string tenantId, string callerUserId, RegisterWebhookRequest request, CancellationToken ct)
        {
            var errors = new Dictionary<string, string[]>();
            var name = request.Name?.Trim() ?? string.Empty;
            if (name.Length is 0 or > 100) errors["name"] = new[] { "A name is required (at most 100 characters)." };
            var provider = request.Provider?.Trim().ToLowerInvariant() ?? string.Empty;
            if (!WebhookProviders.All.Contains(provider)) errors["provider"] = new[] { $"One of: {string.Join(", ", WebhookProviders.All)}." };
            if (errors.Count > 0) return (errors, null);

            var secret = SecretPrefix + Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
            var endpoint = new WebhookEndpoint
            {
                Id = Guid.NewGuid(),
                TenantId = tenantId,
                Name = name,
                Provider = provider,
                ProtectedSecret = _protector.Protect(secret),
                SecretHint = secret[..10],
                CreatedByUserId = callerUserId,
                CreatedAt = DateTime.UtcNow,
            };
            _db.WebhookEndpoints.Add(endpoint);
            await _db.SaveChangesAsync(ct);
            return (null, new RegisteredWebhook(WebhookEndpointView.Of(endpoint), secret));
        }

        public async System.Threading.Tasks.Task<IReadOnlyList<WebhookEndpointView>> ListAsync(string tenantId, CancellationToken ct) =>
            (await _db.WebhookEndpoints.AsNoTracking().Where(e => e.TenantId == tenantId).OrderByDescending(e => e.CreatedAt).ToListAsync(ct))
            .Select(WebhookEndpointView.Of).ToList();

        /// <summary>False when the tenant has no such endpoint. A revoked endpoint answers 404 from then on.</summary>
        public async System.Threading.Tasks.Task<bool> RevokeAsync(string tenantId, Guid id, string callerUserId, CancellationToken ct)
        {
            var endpoint = await _db.WebhookEndpoints.FirstOrDefaultAsync(e => e.Id == id && e.TenantId == tenantId, ct);
            if (endpoint is null) return false;
            if (endpoint.RevokedAt is null)
            {
                endpoint.RevokedAt = DateTime.UtcNow;
                endpoint.RevokedByUserId = callerUserId;
                await _db.SaveChangesAsync(ct);
            }
            return true;
        }

        public string UnprotectSecret(WebhookEndpoint endpoint) => _protector.Unprotect(endpoint.ProtectedSecret);
    }
}
