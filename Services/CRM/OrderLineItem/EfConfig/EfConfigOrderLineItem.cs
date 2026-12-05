// CRM/OrderLineItem/EfConfig/EfConfigOrderLineItem.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.OrderLineItem.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigOrderLineItem : DomainEfConfigBase<CRM.Models.OrderLineItem>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.OrderLineItem> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Quantity).HasColumnType("decimal(18,2)");
            entity.Property(x => x.UnitPrice).HasColumnType("decimal(18,2)");
            entity.Property(x => x.Discount).HasColumnType("decimal(5,2)");
            entity.Property(x => x.TotalPrice).HasColumnType("decimal(18,2)");
            entity.Navigation(e => e.PricebookEntry).AutoInclude();
        }
    }
}