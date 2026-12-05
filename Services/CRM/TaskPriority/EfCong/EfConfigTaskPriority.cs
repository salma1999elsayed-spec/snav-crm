using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.TaskPriority.EfCong
{
    using CRM.Models;
    public class EfConfigTaskPriority : DomainEfConfigBase<TaskPriority>
	{
		public override void Configure(EntityTypeBuilder<TaskPriority> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);      
		}
	}
}
