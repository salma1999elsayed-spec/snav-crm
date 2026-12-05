using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.ActivityState.EfCong
{
    using CRM.Models;

    public class EfConfigActivityState : DomainEfConfigBase<ActivityState>
	{
		public override void Configure(EntityTypeBuilder<ActivityState> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);
 
		}
	}
}
