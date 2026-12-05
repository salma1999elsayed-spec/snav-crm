//using BuildingBlocks.Persistence.EfConfig;
//using Microsoft.EntityFrameworkCore.Metadata.Builders;
//using Microsoft.EntityFrameworkCore;

//namespace CRM.PricebookEntry.EfConfig
//{
//    using CRM.PricebookEntry.Models;

//    public class EfConfigPricebookEntry : DomainEfConfigBase<PricebookEntry>
//    {
//        public override void Configure(EntityTypeBuilder<PricebookEntry> entity)
//        {
//            base.Configure(entity);
//            entity.Property(x => x.ListPrice).HasColumnType("decimal(18,2)");
//            entity.HasIndex(x => new { x.PriceBookId, x.ProductId }).IsUnique();
//            entity.Navigation(e => e.Product).AutoInclude();
//        }
//    }
//}
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.PricebookEntry.EfConfig
{
    using CRM.Models;
    public class EfConfigPricebookEntry : DomainEfConfigBase<CRM.Models.PricebookEntry>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.PricebookEntry> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.ListPrice).HasColumnType("decimal(18,2)");
            entity.HasIndex(x => new { x.PriceBookId, x.ProductId }).IsUnique();
            entity.Navigation(e => e.Product).AutoInclude();
        }
    }
}