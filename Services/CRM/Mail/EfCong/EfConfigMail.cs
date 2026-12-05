using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Mail.EfCong
{     using CRM.Models;
	public class EfConfigMail : DomainEfConfigBase<Mail>
	{
		public override void Configure(EntityTypeBuilder<Mail> entity)
		{
			base.Configure(entity);
            entity.Navigation(e => e.Task).AutoInclude();
        }
	}
}
