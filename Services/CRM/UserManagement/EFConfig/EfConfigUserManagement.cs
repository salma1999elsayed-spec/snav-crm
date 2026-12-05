

using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;


namespace CRM.UserManagement.EFConfig
{
    public class EfConfigUserManagement : DomainEfConfigBase<Models.UserManagement>
    {
        public override void Configure(EntityTypeBuilder<Models.UserManagement> entity)
        {
            base.Configure(entity);

        }
    }
}


