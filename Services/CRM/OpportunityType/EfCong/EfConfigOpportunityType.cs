using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.OpportunityType.EfCong
{
    using CRM.Models;

    public class EfConfigOpportunityType : DomainEfConfigBase<OpportunityType>
	{
		public override void Configure(EntityTypeBuilder<OpportunityType> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);
			 
		}
	}
}
