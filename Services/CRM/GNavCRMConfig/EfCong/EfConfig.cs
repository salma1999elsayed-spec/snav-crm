using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
 
using CRM.CRMConfig.Models;

namespace CRM.CRMConfig.EfCong
{
    public class EfConfig : DomainEfConfigBase<DropDown>
    {
        public override void Configure(EntityTypeBuilder<DropDown> builder)
        {
            base.Configure(builder);
            //builder.Ignore(f => f.TenantId);
        }
    }
}
