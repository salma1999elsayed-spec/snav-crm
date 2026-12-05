

using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;


namespace CRM.Department.EFConfig
{
    public class EfConfigDepartment : DomainEfConfigBase<Models.Department>
    {
        public override void Configure(EntityTypeBuilder<Models.Department> entity)
        {
            base.Configure(entity);

        }
    }
}


