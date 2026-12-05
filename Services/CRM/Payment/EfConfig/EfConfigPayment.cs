// CRM/Payment/EfConfig/EfConfigPayment.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Payment.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigPayment : DomainEfConfigBase<CRM.Models.Payment>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Payment> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Amount).HasColumnType("decimal(18,2)");
            entity.Property(x => x.Method).IsRequired().HasMaxLength(50);
            entity.Property(x => x.Reference).HasMaxLength(100);
        }
    }
}
