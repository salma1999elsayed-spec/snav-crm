using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.ActivityPriority.EfCong
{
    using CRM.Models;

    public class EfConfigActivityPriority : DomainEfConfigBase<ActivityPriority>
	{
		public override void Configure(EntityTypeBuilder<ActivityPriority> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);
 

		}
	}
}
