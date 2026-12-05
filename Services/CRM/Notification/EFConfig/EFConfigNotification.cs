// CRM/Notification/EfConfig/EfConfigNotification.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Notification.EfConfig
{
    using CRM.Models;
    public class EfConfigNotification : DomainEfConfigBase<CRM.Models.Notification>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Notification> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Title).IsRequired().HasMaxLength(200);
        }
    }
}