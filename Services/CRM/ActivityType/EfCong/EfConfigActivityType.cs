using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.ActivityType.EfCong
{
    using CRM.Models;

    public class EfConfigActivityType : DomainEfConfigBase<ActivityType>
	{
		public override void Configure(EntityTypeBuilder<ActivityType> entity)
		{
			base.Configure(entity);

            //builder.Ignore(f => f.TenantId);
     
		}
	}
}
