using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

using Microsoft.EntityFrameworkCore;
namespace CRM.Leads.EfCong
{
    using CRM.Models;
    public class EfConfigLead : DomainEfConfigBase<Lead>
	{
		public override void Configure(EntityTypeBuilder<Lead> entity)
		{
            base.Configure(entity);
            entity.HasIndex(x => x.OwnerId);
            entity.Property(x => x.FirstName).IsRequired().HasMaxLength(100);
            entity.Property(x => x.LastName).IsRequired().HasMaxLength(100);
            entity.Property(x => x.Company).IsRequired().HasMaxLength(200);
            entity.Property(x => x.Email).HasMaxLength(200);
            entity.Property(x => x.Phone).HasMaxLength(50);
            // Channel attribution (B1). No index with TenantId: it is nvarchar(max) on this table.
            entity.Property(x => x.SourceChannel).IsRequired().HasMaxLength(CRM.Shared.SourceChannels.MaxLength)
                .HasDefaultValue(CRM.Shared.SourceChannels.Unknown);

            entity.Navigation(e => e.Account).AutoInclude();
            entity.Navigation(e => e.LeadSource).AutoInclude();
            entity.Navigation(e => e.LeadType).AutoInclude();
            entity.Navigation(e => e.LeadState).AutoInclude();
        }



    }
}
