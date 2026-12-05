using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.ActivityContactAttendee.EfCong
{
    using CRM.Models;

    public class EfConfigActivityContactAttendee : DomainEfConfigBase<ActivityContactAttendee>
	{
		public override void Configure(EntityTypeBuilder<ActivityContactAttendee> entity)
		{
			base.Configure(entity);
            entity.Navigation(e => e.Activity).AutoInclude();
            entity.Navigation(e => e.Contact).AutoInclude();

            //builder.Ignore(f => f.TenantId);


        }
    }
}
