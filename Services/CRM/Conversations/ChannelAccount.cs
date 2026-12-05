using BuildingBlocks.Core.Model;
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Conversations
{
    /// <summary>The kinds of channel a workspace can connect. Sandbox is a test channel with no outside provider.</summary>
    public enum ChannelType
    {
        Sandbox,
        Email,
        WhatsApp,
        Instagram,
        LinkedIn,
        Facebook,
    }

    public enum ChannelAccountStatus
    {
        Connected,
        Disconnected,
        Error,
    }

    /// <summary>
    /// One connected channel of a workspace (CRM.ChannelAccount): a WhatsApp number, a mailbox, an Instagram account,
    /// or a sandbox. <see cref="Credentials"/> holds the provider's tokens encrypted with
    /// <see cref="ChannelCredentials"/> (never in plain text); the audit log records only that it changed.
    /// </summary>
    public record ChannelAccount : Aggregate<Guid>
    {
        public const int DefaultFirstResponseSlaMinutes = 15;

        public ChannelType ChannelType { get; set; }

        public string Name { get; set; } = string.Empty;

        /// <summary>
        /// The provider's id of the account (phone number id, page id, mailbox address, a sandbox's own id). Every
        /// inbound payload must name it: a delivery for another account is rejected.
        /// </summary>
        public string? ExternalAccountId { get; set; }

        /// <summary>The webhook endpoint (auth.WebhookEndpoints) whose deliveries are this account's; one account per endpoint.</summary>
        public Guid? WebhookEndpointId { get; set; }

        /// <summary>The provider credentials, encrypted (<see cref="ChannelCredentials.Protect"/>); null when none are set.</summary>
        public string? Credentials { get; set; }

        public ChannelAccountStatus Status { get; set; } = ChannelAccountStatus.Disconnected;

        public DateTime? LastHealthCheckAt { get; set; }

        public string? LastError { get; set; }

        /// <summary>How long, in calendar minutes, a first inbound message may wait for a reply.</summary>
        public int FirstResponseSlaMinutes { get; set; } = DefaultFirstResponseSlaMinutes;
    }

    public sealed class EfConfigChannelAccount : DomainEfConfigBase<ChannelAccount>
    {
        public const string ConnectedRouteIndex = "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected";

        public override void Configure(EntityTypeBuilder<ChannelAccount> entity)
        {
            base.Configure(entity);
            entity.ToTable("ChannelAccount");
            entity.Property(x => x.ChannelType).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.ExternalAccountId).HasMaxLength(200);
            entity.Property(x => x.Credentials).HasMaxLength(8000);
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.LastError).HasMaxLength(1000);
            entity.Property(x => x.FirstResponseSlaMinutes).HasDefaultValue(ChannelAccount.DefaultFirstResponseSlaMinutes);
            entity.HasIndex(x => new { x.TenantId, x.ChannelType }).HasDatabaseName("IX_ChannelAccount_TenantId_ChannelType");
            // The endpoint lives in the auth schema (another context): no foreign key, but one account per endpoint.
            entity.HasIndex(x => x.WebhookEndpointId)
                .IsUnique()
                .HasFilter("[WebhookEndpointId] IS NOT NULL")
                .HasDatabaseName("UX_ChannelAccount_WebhookEndpointId");
            // Routed channels (WhatsApp, Instagram, Facebook): deliveries find their account by ExternalAccountId across workspaces, so at most
            // one connected account per provider account id in the whole database. Anyone may type an id; only a health
            // check with a token that can read it connects it.
            entity.HasIndex(x => new { x.ChannelType, x.ExternalAccountId })
                .IsUnique()
                .HasFilter("[ExternalAccountId] IS NOT NULL AND [Status] = 'Connected' AND [ChannelType] IN ('WhatsApp', 'Instagram', 'Facebook')")
                .HasDatabaseName(ConnectedRouteIndex);
        }
    }

    /// <summary>
    /// Encrypts and decrypts channel credentials with ASP.NET Core data protection, as webhook secrets are. The key
    /// ring is kept in the database (CRM.DataProtectionKeys, CrmDataProtection), so they stay readable across restarts.
    /// </summary>
    public static class ChannelCredentials
    {
        public const string Purpose = "CRM.Conversations.ChannelCredentials.v1";

        public static string? Protect(IDataProtectionProvider provider, string? plain) =>
            string.IsNullOrEmpty(plain) ? null : provider.CreateProtector(Purpose).Protect(plain);

        public static string? Unprotect(IDataProtectionProvider provider, string? protectedValue) =>
            string.IsNullOrEmpty(protectedValue) ? null : provider.CreateProtector(Purpose).Unprotect(protectedValue);
    }
}
