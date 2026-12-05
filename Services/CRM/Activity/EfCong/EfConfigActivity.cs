using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Activity.EfCong
{
    using CRM.Models;

    public class EfConfigActivity : DomainEfConfigBase<Activity>
	{
		public override void Configure(EntityTypeBuilder<Activity> entity)
		{
			base.Configure(entity);
            entity.Navigation(e => e.ActivityPriority).AutoInclude();
            entity.Navigation(e => e.ActivityState).AutoInclude();
            entity.Navigation(e => e.ActivityType).AutoInclude();
            entity.Navigation(e => e.Account).AutoInclude();
            entity.HasIndex(e => e.ParentTaskId);
            entity.HasIndex(e => e.ContactId);
            entity.HasIndex(e => e.LeadId);
            entity.Property(e => e.Location).HasMaxLength(255);
            entity.HasIndex(e => e.ContractId);
            entity.HasIndex(e => e.CaseId);
            entity.HasIndex(e => new { e.ReminderAt, e.ReminderSentAt });
            //builder.Ignore(f => f.TenantId);


        }
    }
}
