using BuildingBlocks.Core.Model;
using BuildingBlocks.Persistence.EfConfig;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Conversations
{
    public enum ConversationStatus
    {
        Open,
        Pending,
        Closed,
    }

    /// <summary>
    /// One thread with one customer on one channel account (CRM.Conversation). <see cref="ExternalThreadId"/> is the
    /// provider's thread (unique per tenant and channel account). <see cref="OwnerId"/> is the assignee: team visibility
    /// as for other owned records, and in v1 an unassigned conversation is visible to all staff. It may be linked to
    /// a Lead, Contact, Account, Opportunity, Case and/or Order; a link is cleared when that record is deleted
    /// (<see cref="ConversationLinkCleanup"/>).
    /// </summary>
    public record Conversation : Aggregate<Guid>, IHasOwner
    {
        public const int PreviewMaxLength = 200;
        public const int SubjectMaxLength = 300;

        public Guid ChannelAccountId { get; set; }

        public string ExternalThreadId { get; set; } = string.Empty;

        /// <summary>The customer's address on the channel: phone number, e-mail address, account handle.</summary>
        public string CustomerHandle { get; set; } = string.Empty;

        public string? CustomerDisplayName { get; set; }

        /// <summary>The customer's e-mail when the handle is not one (a LinkedIn Lead Gen form): for auto-link and create-lead.</summary>
        public string? CustomerEmail { get; set; }

        public ConversationStatus Status { get; set; } = ConversationStatus.Open;

        public string? OwnerId { get; set; }

        public Guid? LeadId { get; set; }

        public Guid? ContactId { get; set; }

        public Guid? AccountId { get; set; }

        public Guid? OpportunityId { get; set; }

        /// <summary>A support case opened about this conversation (a complaint, a return).</summary>
        public Guid? CaseId { get; set; }

        /// <summary>The order the conversation is about (shipping, a return).</summary>
        public Guid? OrderId { get; set; }

        public DateTime? LastMessageAt { get; set; }

        public string? LastMessagePreview { get; set; }

        public DateTime? FirstInboundAt { get; set; }

        /// <summary>When the customer last wrote (UTC): channels with a reply window (WhatsApp, 24 hours) count from it.</summary>
        public DateTime? LastInboundAt { get; set; }

        /// <summary>The provider's id of the customer's latest message (an e-mail reply's In-Reply-To).</summary>
        public string? LastInboundExternalId { get; set; }

        /// <summary>The thread's subject, from its first e-mail (null for channels without subjects).</summary>
        public string? Subject { get; set; }

        /// <summary>FirstInboundAt plus the channel's first-response SLA; null until a customer writes.</summary>
        public DateTime? FirstResponseDueAt { get; set; }

        public DateTime? FirstResponseAt { get; set; }

        public bool IsSlaBreached { get; set; }

        public int UnreadCount { get; set; }
    }

    public sealed class EfConfigConversation : DomainEfConfigBase<Conversation>
    {
        public override void Configure(EntityTypeBuilder<Conversation> entity)
        {
            base.Configure(entity);
            entity.ToTable("Conversation");
            entity.Property(x => x.ExternalThreadId).IsRequired().HasMaxLength(200);
            entity.Property(x => x.CustomerHandle).IsRequired().HasMaxLength(320);
            entity.Property(x => x.CustomerDisplayName).HasMaxLength(200);
            entity.Property(x => x.CustomerEmail).HasMaxLength(320);
            entity.Property(x => x.Status).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.OwnerId).HasMaxLength(250);
            entity.Property(x => x.LastMessagePreview).HasMaxLength(Conversation.PreviewMaxLength);
            entity.Property(x => x.LastInboundExternalId).HasMaxLength(200);
            entity.Property(x => x.Subject).HasMaxLength(Conversation.SubjectMaxLength);

            // A channel account with conversations is not deleted (it is disconnected instead).
            entity.HasOne<ChannelAccount>().WithMany().HasForeignKey(x => x.ChannelAccountId).OnDelete(DeleteBehavior.Restrict);

            // Optional links, as the other optional links to these records: the database refuses a dangling link, and
            // ConversationLinkCleanup clears them in the save that deletes the record.
            entity.HasOne<CRM.Models.Lead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.ClientSetNull);
            entity.HasOne<CRM.Models.Contact>().WithMany().HasForeignKey(x => x.ContactId).OnDelete(DeleteBehavior.ClientSetNull);
            entity.HasOne<CRM.Models.Account>().WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.ClientSetNull);
            entity.HasOne<CRM.Models.Opportunity>().WithMany().HasForeignKey(x => x.OpportunityId).OnDelete(DeleteBehavior.ClientSetNull);
            entity.HasOne<CRM.Models.Case>().WithMany().HasForeignKey(x => x.CaseId).OnDelete(DeleteBehavior.ClientSetNull);
            entity.HasOne<CRM.Models.Order>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.ClientSetNull);

            entity.HasIndex(x => new { x.TenantId, x.ChannelAccountId, x.ExternalThreadId })
                .IsUnique()
                .HasDatabaseName("UX_Conversation_TenantId_ChannelAccountId_ExternalThreadId");
            entity.HasIndex(x => new { x.TenantId, x.Status, x.LastMessageAt })
                .HasDatabaseName("IX_Conversation_TenantId_Status_LastMessageAt");
            entity.HasIndex(x => new { x.TenantId, x.OwnerId })
                .HasDatabaseName("IX_Conversation_TenantId_OwnerId");
            // The SLA sweep: waiting for a first reply and not yet breached.
            entity.HasIndex(x => new { x.TenantId, x.FirstResponseDueAt })
                .HasFilter("[FirstResponseAt] IS NULL AND [IsSlaBreached] = 0")
                .HasDatabaseName("IX_Conversation_TenantId_FirstResponseDueAt_Waiting");
        }
    }

    /// <summary>
    /// A deleted Lead, Contact, Account, Opportunity, Case or Order is unlinked from its conversations in the same save (run by
    /// ApplicationDbContext before the audit capture, so each unlink is audited as an Update of the conversation). The
    /// conversation itself stays. Bulk deletes (ExecuteDelete, raw SQL) skip this, and the database then refuses them.
    /// </summary>
    public static class ConversationLinkCleanup
    {
        public static void ClearLinksToDeletedRecords(DbContext context)
        {
            var deleted = Deleted(context);
            if (deleted.Count == 0) return;
            Clear(context.Set<Conversation>().Where(Matches(deleted)).ToList(), deleted);
        }

        public static async System.Threading.Tasks.Task ClearLinksToDeletedRecordsAsync(DbContext context, CancellationToken cancellationToken)
        {
            var deleted = Deleted(context);
            if (deleted.Count == 0) return;
            Clear(await context.Set<Conversation>().Where(Matches(deleted)).ToListAsync(cancellationToken), deleted);
        }

        private sealed record DeletedIds(List<Guid> Leads, List<Guid> Contacts, List<Guid> Accounts, List<Guid> Opportunities, List<Guid> Cases,
            List<Guid> Orders)
        {
            public int Count => Leads.Count + Contacts.Count + Accounts.Count + Opportunities.Count + Cases.Count + Orders.Count;
        }

        private static DeletedIds Deleted(DbContext context)
        {
            List<Guid> Of<T>() where T : Aggregate<Guid> =>
                context.ChangeTracker.Entries<T>().Where(e => e.State == EntityState.Deleted).Select(e => e.Entity.Id).ToList();
            return new DeletedIds(Of<CRM.Models.Lead>(), Of<CRM.Models.Contact>(), Of<CRM.Models.Account>(), Of<CRM.Models.Opportunity>(),
                Of<CRM.Models.Case>(), Of<CRM.Models.Order>());
        }

        private static System.Linq.Expressions.Expression<Func<Conversation, bool>> Matches(DeletedIds d) =>
            c => (c.LeadId != null && d.Leads.Contains(c.LeadId.Value))
                 || (c.ContactId != null && d.Contacts.Contains(c.ContactId.Value))
                 || (c.AccountId != null && d.Accounts.Contains(c.AccountId.Value))
                 || (c.OpportunityId != null && d.Opportunities.Contains(c.OpportunityId.Value))
                 || (c.CaseId != null && d.Cases.Contains(c.CaseId.Value))
                 || (c.OrderId != null && d.Orders.Contains(c.OrderId.Value));

        private static void Clear(List<Conversation> conversations, DeletedIds d)
        {
            foreach (var c in conversations)
            {
                if (c.LeadId is { } lead && d.Leads.Contains(lead)) c.LeadId = null;
                if (c.ContactId is { } contact && d.Contacts.Contains(contact)) c.ContactId = null;
                if (c.AccountId is { } account && d.Accounts.Contains(account)) c.AccountId = null;
                if (c.OpportunityId is { } opportunity && d.Opportunities.Contains(opportunity)) c.OpportunityId = null;
                if (c.CaseId is { } caseId && d.Cases.Contains(caseId)) c.CaseId = null;
                if (c.OrderId is { } order && d.Orders.Contains(order)) c.OrderId = null;
            }
        }
    }
}
