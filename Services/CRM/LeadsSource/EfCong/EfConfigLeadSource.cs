using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.LeadsSource.EfCong
{     using CRM.Models;
	public class EfConfigLeadSource : DomainEfConfigBase<LeadSource>
	{
		public override void Configure(EntityTypeBuilder<LeadSource> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId); 

		}
	}
}
