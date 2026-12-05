using BuildingBlocks.Core.Model;
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Conversations
{
    public enum MessageDirection
    {
        Inbound,
        Outbound,
    }

    /// <summary>Received: an inbound message. Queued → Sent or Failed: an outbound one (Queued rows are the send queue).</summary>
    public enum MessageDeliveryStatus
    {
        Received,
        Queued,
        Sent,
        Failed,
    }

    /// <summary>
    /// One message of a conversation (CRM.ConversationMessage). <see cref="ChannelAccountId"/> is the conversation's,
    /// copied so <see cref="ExternalMessageId"/> (the provider's message id) is unique per tenant and channel account:
    /// the same message delivered twice is stored once. Messages are not audited: they are the conversation's content,
    /// not changes to CRM data, and they hold personal data.
    /// </summary>
    public record ConversationMessage : Aggregate<Guid>
    {
        public const int ErrorMaxLength = 1000;

        public Guid ConversationId { get; set; }

        public Guid ChannelAccountId { get; set; }

        public MessageDirection Direction { get; set; }

        /// <summary>The provider's id; null for an outbound message not sent yet.</summary>
        public string? ExternalMessageId { get; set; }

        public string Body { get; set; } = string.Empty;

        public string? SenderHandle { get; set; }

        public string? SenderName { get; set; }

        /// <summary>The user who wrote an outbound message; null for inbound ones.</summary>
        public string? AuthorUserId { get; set; }

        public MessageDeliveryStatus DeliveryStatus { get; set; }

        public string? ErrorMessage { get; set; }

        /// <summary>Outbound: how many times sending was tried (<see cref="OutboundMessageDispatcher.MaxSendAttempts"/> at most).</summary>
        public int SendAttempts { get; set; }

        /// <summary>
        /// Outbound: when the dispatch sweep may (re)try it; null when it never will (sent, or failed for good). While a
        /// send runs it is a short lease, so two runs never send the same message.
        /// </summary>
        public DateTime? NextAttemptAt { get; set; }

        /// <summary>
        /// Outbound: the workflow rule that sent this automated reply (null for replies people write). The workflow loop
        /// guards read it: cooldown per rule, a cap per conversation, and inbound echoes of an automated reply.
        /// </summary>
        public Guid? WorkflowRuleId { get; set; }
    }

    public sealed class EfConfigConversationMessage : DomainEfConfigBase<ConversationMessage>
    {
        public override void Configure(EntityTypeBuilder<ConversationMessage> entity)
        {
            base.Configure(entity);
            entity.ToTable("ConversationMessage");
            entity.Property(x => x.Direction).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.ExternalMessageId).HasMaxLength(200);
            entity.Property(x => x.Body).IsRequired();
            entity.Property(x => x.SenderHandle).HasMaxLength(320);
            entity.Property(x => x.SenderName).HasMaxLength(200);
            entity.Property(x => x.AuthorUserId).HasMaxLength(250);
            entity.Property(x => x.DeliveryStatus).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.ErrorMessage).HasMaxLength(ConversationMessage.ErrorMaxLength);

            // A conversation's messages go with it; the channel account is kept while it has messages.
            entity.HasOne<Conversation>().WithMany().HasForeignKey(x => x.ConversationId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne<ChannelAccount>().WithMany().HasForeignKey(x => x.ChannelAccountId).OnDelete(DeleteBehavior.Restrict);

            entity.HasIndex(x => new { x.TenantId, x.ChannelAccountId, x.ExternalMessageId })
                .IsUnique()
                .HasFilter("[ExternalMessageId] IS NOT NULL")
                .HasDatabaseName("UX_ConversationMessage_TenantId_ChannelAccountId_ExternalMessageId");
            entity.HasIndex(x => new { x.TenantId, x.ConversationId, x.CreatedAt })
                .HasDatabaseName("IX_ConversationMessage_TenantId_ConversationId_CreatedAt");
            entity.Property(x => x.SendAttempts).HasDefaultValue(0);
            // The send queue: outbound messages still to (re)try, by when.
            entity.HasIndex(x => new { x.TenantId, x.NextAttemptAt })
                .HasFilter("[DeliveryStatus] IN ('Queued', 'Failed') AND [NextAttemptAt] IS NOT NULL")
                .HasDatabaseName("IX_ConversationMessage_TenantId_SendQueue");
        }
    }
}
