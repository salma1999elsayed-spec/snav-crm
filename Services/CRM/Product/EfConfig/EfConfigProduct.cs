using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Product.EfConfig
{
    using CRM.Models;
    public class EfConfigProduct : DomainEfConfigBase<Product>
    {
        public override void Configure(EntityTypeBuilder<Product> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(200);
            entity.Property(x => x.Code).HasMaxLength(50);
            entity.Property(x => x.Sku).HasMaxLength(100);
            // A code is unique within a workspace: two workspaces can each have a product "P-100".
            entity.HasIndex("TenantId", nameof(Product.Code)).IsUnique().HasFilter("[Code] IS NOT NULL");
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
        }
    }
}