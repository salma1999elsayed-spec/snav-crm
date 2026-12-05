using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.AccountLifecycleStatus.EfCong
{
    using CRM.Models;
    public class EfConfigAccountLifecycleStatus : DomainEfConfigBase<AccountLifecycleStatus>
    {
        public override void Configure(EntityTypeBuilder<AccountLifecycleStatus> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Description).IsRequired().HasMaxLength(200);
            entity.Property(x => x.Code).HasMaxLength(50);
        }
    }
}