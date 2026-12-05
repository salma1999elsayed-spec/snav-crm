using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Opportunity.EfCong
{     using CRM.Models;
    public class EfConfigOpportunity : DomainEfConfigBase<Opportunity>
    {
        public override void Configure(EntityTypeBuilder<Opportunity> entity)
        {
            base.Configure(entity);
            entity.HasIndex(x => x.OwnerId);
            entity.ToTable("Opportunity");
            entity.Navigation(e => e.Account).AutoInclude();
            entity.Navigation(e => e.OpportunityStage).AutoInclude();
            entity.Navigation(e => e.OpportunityType).AutoInclude();
            entity.Navigation(e => e.Sector).AutoInclude();
            entity.Navigation(e => e.OpportunityState).AutoInclude();
            // Campaign ROI reads deals by their Primary Campaign Source.
            entity.HasIndex(e => e.PrimaryCampaignId);
            // Channel attribution (B1). No index with TenantId: it is nvarchar(max) on this table.
            entity.Property(x => x.SourceChannel).IsRequired().HasMaxLength(CRM.Shared.SourceChannels.MaxLength)
                .HasDefaultValue(CRM.Shared.SourceChannels.Unknown);
            //builder.Ignore(f => f.TenantId);

        }
    }
}
