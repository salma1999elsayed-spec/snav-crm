using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.AccountClassification.EfCong
{
    using CRM.Models;
    public class EfConfigAccountClassification : DomainEfConfigBase<AccountClassification>
    {
        public override void Configure(EntityTypeBuilder<AccountClassification> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Description).IsRequired().HasMaxLength(200);
            entity.Property(x => x.Code).HasMaxLength(50);
        }
    }
}