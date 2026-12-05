using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.RecordHistory.EfConfig
{
    /// <summary>RecordId is indexed, not a foreign key: a history row may belong to any tracked entity.</summary>
    public class EfConfigRecordHistory : DomainEfConfigBase<CRM.Models.RecordHistory>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.RecordHistory> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.EntityName).IsRequired().HasMaxLength(50);
            entity.Property(x => x.Field).IsRequired().HasMaxLength(50);
            entity.Property(x => x.OldValue).HasMaxLength(250);
            entity.Property(x => x.NewValue).HasMaxLength(250);
            entity.HasIndex(x => new { x.EntityName, x.RecordId });
        }
    }
}
