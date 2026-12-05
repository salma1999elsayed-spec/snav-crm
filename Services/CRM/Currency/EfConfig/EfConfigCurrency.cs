// CRM/Currency/EfConfig/EfConfigCurrency.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Currency.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigCurrency : DomainEfConfigBase<CRM.Models.Currency>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Currency> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Code).IsRequired().HasMaxLength(10);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(50);
            entity.Property(x => x.ExchangeRate).HasColumnType("decimal(18,6)");
            // A code is unique within a workspace: every workspace can have its own USD.
            entity.HasIndex("TenantId", nameof(CRM.Models.Currency.Code)).IsUnique();
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
        }
    }
}