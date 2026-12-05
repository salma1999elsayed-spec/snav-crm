// CRM/Case/EfConfig/EfConfigCase.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.Case.EfConfig
{
    using CRM.Models;
    public class EfConfigCase : DomainEfConfigBase<CRM.Models.Case>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Case> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Subject).IsRequired().HasMaxLength(200);
            entity.Navigation(e => e.Account).AutoInclude();
            entity.Navigation(e => e.Contact).AutoInclude();
            // A queue that still holds cases cannot be deleted (409 RecordHasRelatedRecords): move the cases first.
            entity.HasOne(e => e.Queue).WithMany().HasForeignKey(e => e.QueueId)
                .OnDelete(Microsoft.EntityFrameworkCore.DeleteBehavior.Restrict);
            entity.Navigation(e => e.Queue).AutoInclude();
        }
    }
}