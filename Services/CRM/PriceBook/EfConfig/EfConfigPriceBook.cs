using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.PriceBook.EfConfig
{
    using CRM.Models;
    public class EfConfigPriceBook : DomainEfConfigBase<PriceBook>
    {
        public override void Configure(EntityTypeBuilder<PriceBook> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(200);
            entity.Property(x => x.Code).HasMaxLength(50);
            entity.Property(x => x.Description).HasMaxLength(1000);
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
        }
    }
}