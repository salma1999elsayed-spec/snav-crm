using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Queue.EfConfig
{
    using CRM.Models;
    public class EfConfigQueue : DomainEfConfigBase<CRM.Models.Queue>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Queue> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.SupportedObjects).HasMaxLength(200);
        }
    }
}