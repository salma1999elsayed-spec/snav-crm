using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.QueueMember.EfConfig
{
    using CRM.Models;
    public class EfConfigQueueMember : DomainEfConfigBase<CRM.Models.QueueMember>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.QueueMember> entity)
        {
            base.Configure(entity);
            entity.HasIndex(x => new { x.QueueId, x.UserId }).IsUnique();
        }
    }
}