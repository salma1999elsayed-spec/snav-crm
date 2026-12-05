using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CRM.ListView.EfConfig
{
    using CRM.Models;
    public class EfConfigListView : DomainEfConfigBase<CRM.Models.ListView>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.ListView> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
            entity.Property(x => x.EntityType).IsRequired().HasMaxLength(50);
            entity.Property(x => x.Visibility).HasMaxLength(20);
            entity.Property(x => x.ColumnsJson).HasMaxLength(4000);
            entity.Property(x => x.SortField).HasMaxLength(ListViewLayout.MaxKeyLength);
            entity.Property(x => x.SortDirection).HasMaxLength(4);
        }
    }

    public class EfConfigListViewDefault : DomainEfConfigBase<ListViewDefault>
    {
        public override void Configure(EntityTypeBuilder<ListViewDefault> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.UserId).IsRequired().HasMaxLength(250);
            entity.Property(x => x.EntityType).IsRequired().HasMaxLength(50);
            entity.Property(x => x.ViewKey).IsRequired().HasMaxLength(ListViewLayout.MaxViewKeyLength);
            entity.HasIndex(x => new { x.TenantId, x.UserId, x.EntityType }).IsUnique()
                .HasDatabaseName("UX_ListViewDefault_TenantId_UserId_EntityType");
        }
    }
}
