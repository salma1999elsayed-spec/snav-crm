using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.LabelAssignment.EfConfig
{
    using CRM.Models;
    public class EfConfigLabelAssignment : DomainEfConfigBase<CRM.Models.LabelAssignment>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.LabelAssignment> entity)
        {
            base.Configure(entity);
            entity.Navigation(e => e.Label).AutoInclude();
        }
    }
}