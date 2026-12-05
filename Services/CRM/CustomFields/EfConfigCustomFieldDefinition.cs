using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.CustomFields
{
    /// <summary>CRM.CustomFieldDefinition; enums are stored by name. One key per tenant and entity type.</summary>
    public sealed class EfConfigCustomFieldDefinition : DomainEfConfigBase<CustomFieldDefinition>
    {
        public override void Configure(EntityTypeBuilder<CustomFieldDefinition> entity)
        {
            base.Configure(entity);
            entity.ToTable("CustomFieldDefinition");
            entity.Property(x => x.EntityType).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.Type).HasConversion<string>().HasMaxLength(20).IsRequired();
            entity.Property(x => x.Key).IsRequired().HasMaxLength(50);
            entity.Property(x => x.Label).IsRequired().HasMaxLength(100);
            entity.Property(x => x.HelpText).HasMaxLength(250);

            entity.HasIndex(x => new { x.TenantId, x.EntityType, x.Key })
                .IsUnique()
                .HasDatabaseName("UX_CustomFieldDefinition_TenantId_EntityType_Key");
        }
    }
}
