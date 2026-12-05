using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.LeadState.EfCong
{     using CRM.Models;
	public class EfConfigLeadState : DomainEfConfigBase<LeadState>
	{
		public override void Configure(EntityTypeBuilder<LeadState> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);
			 

		}
	}
}
