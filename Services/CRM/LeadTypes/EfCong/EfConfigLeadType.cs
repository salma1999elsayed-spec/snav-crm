using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.LeadType.EfCong
{     using CRM.Models;
    public class EfConfigLeadType : DomainEfConfigBase<LeadType>
    {
        public override void Configure(EntityTypeBuilder<LeadType> entity)
        {
            base.Configure(entity);

            //builder.Ignore(f => f.TenantId);
             

        }
    }
}
