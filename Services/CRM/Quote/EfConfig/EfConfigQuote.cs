// CRM/Quote/EfConfig/EfConfigQuote.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Quote.EfConfig
{
    using CRM.Models;
    public class EfConfigQuote : DomainEfConfigBase<CRM.Models.Quote>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Quote> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(150);
            entity.Property(x => x.WarehouseErpId).HasMaxLength(100);
            entity.Property(x => x.WarehouseCode).HasMaxLength(50);
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.Property(x => x.ErpNo).HasMaxLength(50);
            entity.Property(x => x.ErpStatus).HasMaxLength(50);
            entity.Property(x => x.ErpHash).HasMaxLength(64);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
            entity.Property(x => x.CurrencyCode).HasMaxLength(10);
            // Optional now (an ERP quotation has none), still deleted with its opportunity as before.
            entity.HasOne(x => x.Opportunity).WithMany().HasForeignKey(x => x.OpportunityId).OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(x => x.Account).WithMany().HasForeignKey(x => x.AccountId).OnDelete(DeleteBehavior.NoAction);
        }
    }
}