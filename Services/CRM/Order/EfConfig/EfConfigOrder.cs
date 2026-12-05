// CRM/Order/EfConfig/EfConfigOrder.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Order.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigOrder : DomainEfConfigBase<CRM.Models.Order>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Order> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.OrderNumber).IsRequired().HasMaxLength(50);
            entity.Property(x => x.TotalAmount).HasColumnType("decimal(18,2)");
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.Property(x => x.ErpStatus).HasMaxLength(50);
            entity.Property(x => x.ErpHash).HasMaxLength(64);
            entity.Property(x => x.CurrencyCode).HasMaxLength(10);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
        }
    }
}