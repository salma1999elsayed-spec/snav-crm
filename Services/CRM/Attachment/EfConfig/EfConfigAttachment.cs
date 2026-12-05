using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Attachment.EfConfig
{
    using CRM.Models;
    public class EfConfigAttachment : DomainEfConfigBase<CRM.Models.Attachment>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Attachment> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.FileName).IsRequired().HasMaxLength(255);
            // Empty when the server keeps the file itself in Content.
            entity.Property(x => x.FileUrl).IsRequired().HasMaxLength(1000);
            entity.HasIndex(x => x.CampaignId);
            entity.HasIndex(x => x.CaseId);
            entity.Property(x => x.ContentType).HasMaxLength(150);
        }
    }
}