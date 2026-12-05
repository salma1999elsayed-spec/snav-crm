// CRM/QuoteLineItem/EfConfig/EfConfigQuoteLineItem.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.QuoteLineItem.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigQuoteLineItem : DomainEfConfigBase<CRM.Models.QuoteLineItem>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.QuoteLineItem> entity)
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