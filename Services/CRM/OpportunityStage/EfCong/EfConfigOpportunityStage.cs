using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.OpportunityStage.EfCong
{     using CRM.Models;
    public class EfConfigOpportunityStage : DomainEfConfigBase<OpportunityStage>
    {
        public override void Configure(EntityTypeBuilder<OpportunityStage> entity)
        {
            base.Configure(entity);

            //builder.Ignore(f => f.TenantId);
 
        }
    }
}
