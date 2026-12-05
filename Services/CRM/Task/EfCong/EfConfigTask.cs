using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Task.EfCong
{     using CRM.Models;
	public class EfConfigTask : DomainEfConfigBase<Task>
	{
		public override void Configure(EntityTypeBuilder<Task> entity)
		{
			base.Configure(entity);

            //builder.Ignore(f => f.TenantId);     
            entity.Navigation(e => e.Activity).AutoInclude();
            entity.Navigation(e => e.TaskPriority).AutoInclude();
            entity.HasIndex(e => e.CaseId);
            entity.HasIndex(e => e.ContractId);
            entity.HasIndex(e => e.ConversationId);
            entity.HasIndex(e => new { e.ReminderAt, e.ReminderSentAt });
            entity.HasIndex(e => e.ParentTaskId);


        }
    }
}
