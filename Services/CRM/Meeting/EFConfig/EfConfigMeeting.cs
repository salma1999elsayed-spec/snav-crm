

using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;


namespace CRM.Meeting.EFConfig
{
    public class EfConfigMeeting : DomainEfConfigBase<Models.Meeting>
    {
        public override void Configure(EntityTypeBuilder<Models.Meeting> entity)
        {
            base.Configure(entity);

            entity.Navigation(e => e.Contact).AutoInclude();
        }
    }
}


