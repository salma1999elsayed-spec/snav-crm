using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.EmailMessage.EfConfig
{
    using CRM.Models;
    public class EfConfigEmailMessage : DomainEfConfigBase<CRM.Models.EmailMessage>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.EmailMessage> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Subject).IsRequired().HasMaxLength(250);
            entity.Property(x => x.Body).HasMaxLength(4000);
            entity.HasIndex(x => x.ParentTaskId);
        }
    }
}