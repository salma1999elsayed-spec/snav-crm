using BuildingBlocks.Persistence.EfConfig;
using CRM.ModuleParameters.Models;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.ModuleParameters.EFConfig
{
    public class EfConfigModuleParameter : DomainEfConfigBase<ModuleParameter>
    {
        public override void Configure(EntityTypeBuilder<ModuleParameter> entity)
        {
            base.Configure(entity);
        }
    }
}
