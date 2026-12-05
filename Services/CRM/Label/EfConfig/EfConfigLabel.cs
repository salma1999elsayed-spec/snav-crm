using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Label.EfConfig
{
    using CRM.Models;
    public class EfConfigLabel : DomainEfConfigBase<CRM.Models.Label>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Label> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.Color).HasMaxLength(20);
        }
    }
}