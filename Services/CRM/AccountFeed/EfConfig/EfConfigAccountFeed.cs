using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.AccountFeed.EfConfig
{
    using CRM.Models;

    public class EfConfigAccountUpdate : DomainEfConfigBase<AccountUpdate>
    {
        public override void Configure(EntityTypeBuilder<AccountUpdate> entity)
        {
            base.Configure(entity);
            entity.ToTable("AccountUpdates", "CRM");
            entity.Property(x => x.UserId).IsRequired().HasMaxLength(100);
            entity.Property(x => x.Content).IsRequired().HasMaxLength(AccountFeedLog.ContentMaxLength);
            // An account's posts go with it.
            entity.HasOne(x => x.Account).WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => new { x.AccountId, x.CreatedAt });
        }
    }

    public class EfConfigUpdateComment : DomainEfConfigBase<UpdateComment>
    {
        public override void Configure(EntityTypeBuilder<UpdateComment> entity)
        {
            base.Configure(entity);
            entity.ToTable("UpdateComments", "CRM");
            entity.Property(x => x.UserId).IsRequired().HasMaxLength(100);
            entity.Property(x => x.CommentText).IsRequired().HasMaxLength(AccountFeedLog.ContentMaxLength);
            entity.HasOne(x => x.Update).WithMany(u => u.Comments).HasForeignKey(x => x.UpdateId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => new { x.UpdateId, x.CreatedAt });
        }
    }

    public class EfConfigFeedMention : DomainEfConfigBase<FeedMention>
    {
        public override void Configure(EntityTypeBuilder<FeedMention> entity)
        {
            base.Configure(entity);
            entity.ToTable("FeedMentions", "CRM");
            entity.Property(x => x.MentionedUserId).IsRequired().HasMaxLength(100);
            entity.HasOne<AccountUpdate>().WithMany().HasForeignKey(x => x.UpdateId).OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(x => x.UpdateId);
            entity.HasIndex(x => x.MentionedUserId);
        }
    }
}
