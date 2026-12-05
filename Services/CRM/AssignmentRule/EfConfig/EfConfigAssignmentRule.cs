using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.AssignmentRule.EfConfig
{
    using CRM.Models;
    public class EfConfigAssignmentRule : DomainEfConfigBase<CRM.Models.AssignmentRule>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.AssignmentRule> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.EntityType).IsRequired().HasMaxLength(50);
            entity.Property(x => x.FieldName).IsRequired().HasMaxLength(50);
            entity.Property(x => x.FieldValue).IsRequired().HasMaxLength(200);
            entity.Navigation(e => e.TargetQueue).AutoInclude();
        }
    }
}