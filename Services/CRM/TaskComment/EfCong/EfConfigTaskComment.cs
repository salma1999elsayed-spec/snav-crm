using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.TaskComment.EfCong
{
    using CRM.Models;
    public class EfConfigTaskComment : DomainEfConfigBase<TaskComment>
	{
		public override void Configure(EntityTypeBuilder<TaskComment> entity)
		{
			base.Configure(entity);

			//builder.Ignore(f => f.TenantId);     
		 

			 
		}
	}
}
