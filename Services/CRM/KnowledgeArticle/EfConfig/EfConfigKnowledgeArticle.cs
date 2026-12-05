using Microsoft.EntityFrameworkCore;
// CRM/KnowledgeArticle/EfConfig/EfConfigKnowledgeArticle.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.KnowledgeArticle.EfConfig
{
    using CRM.Models;
    public class EfConfigKnowledgeArticle : DomainEfConfigBase<CRM.Models.KnowledgeArticle>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.KnowledgeArticle> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Title).IsRequired().HasMaxLength(200);
            entity.Property(x => x.ArticleNumber).HasMaxLength(50);
            entity.Property(x => x.UrlName).HasMaxLength(255);
            entity.Property(x => x.Summary).HasMaxLength(1000);
            entity.Property(x => x.PublicationStatus).IsRequired().HasMaxLength(20).HasDefaultValue(KnowledgeArticleStatuses.Draft);
            entity.Property(x => x.ValidationStatus).HasMaxLength(50);
            entity.Property(x => x.Owner).HasMaxLength(200);
            entity.Property(x => x.ArchivedBy).HasMaxLength(200);
            entity.Property(x => x.VisibleInternal).HasDefaultValue(true);
        }
    }
}