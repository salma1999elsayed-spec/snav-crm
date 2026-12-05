using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.CampaignMember.EfConfig
{
    using CRM.Models;
    public class EfConfigCampaignMember : DomainEfConfigBase<CRM.Models.CampaignMember>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.CampaignMember> entity)
        {
            base.Configure(entity);
            entity.Navigation(e => e.Lead).AutoInclude();
            entity.Navigation(e => e.Contact).AutoInclude();
        }
    }
}