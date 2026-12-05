using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Catalog.EfConfig
{
    using CRM.Models;
    public class EfConfigCatalog : DomainEfConfigBase<CRM.Models.Catalog>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Catalog> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(150);
            // Unique per tenant, not across tenants.
            entity.HasIndex("TenantId", nameof(CRM.Models.Catalog.Name)).IsUnique();
        }
    }
}
