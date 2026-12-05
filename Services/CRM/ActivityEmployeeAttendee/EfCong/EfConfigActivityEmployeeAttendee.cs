using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.ActivityEmployeeAttendee.EfCong
{
    using CRM.Models;

    public class EfConfigActivityEmployeeAttendee : DomainEfConfigBase<ActivityEmployeeAttendee>
	{
		public override void Configure(EntityTypeBuilder<ActivityEmployeeAttendee> entity)
		{
			base.Configure(entity);
            entity.Navigation(e => e.Activity).AutoInclude();

            //builder.Ignore(f => f.TenantId); 


        }
    }
}
