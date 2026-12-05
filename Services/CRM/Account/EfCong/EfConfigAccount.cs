using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Account.EfCong
{
    using CRM.Models;
    public class EfConfigAccount : DomainEfConfigBase<Account>
    {
        public override void Configure(EntityTypeBuilder<Account> entity)
        {
            base.Configure(entity);
            entity.HasIndex(x => x.OwnerId);
            entity.Property(x => x.ErpId).HasMaxLength(100);
            entity.HasIndex(x => x.ErpId).IsUnique().HasFilter("[ErpId] IS NOT NULL");
            entity.Navigation(e => e.AccountType).AutoInclude();
            entity.Navigation(e => e.Sector).AutoInclude();
            entity.Navigation("AccountClassification").AutoInclude();
            entity.Navigation(e => e.AccountLifecycleStatus).AutoInclude();
            entity.Navigation(e => e.Industry).AutoInclude();
        }
    }
}
