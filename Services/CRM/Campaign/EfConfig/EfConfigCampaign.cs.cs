using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Campaign.EfConfig
{
    using CRM.Models;
    public class EfConfigCampaign : DomainEfConfigBase<CRM.Models.Campaign>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Campaign> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(150);
        }
    }
}