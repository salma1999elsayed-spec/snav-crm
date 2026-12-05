using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.ActivityLeadAttendee.EfConfig
{
    using CRM.Models;
    public class EfConfigActivityLeadAttendee : DomainEfConfigBase<CRM.Models.ActivityLeadAttendee>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.ActivityLeadAttendee> entity)
        {
            base.Configure(entity);
            entity.Navigation(e => e.Activity).AutoInclude();
            entity.Navigation(e => e.Lead).AutoInclude();
        }
    }
}