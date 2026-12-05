// CRM/Contract/EfConfig/EfConfigContract.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Contract.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigContract : DomainEfConfigBase<CRM.Models.Contract>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Contract> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.ContractNumber).IsRequired().HasMaxLength(50);
            entity.Property(x => x.ContractValue).HasColumnType("decimal(18,2)");
            entity.Property(x => x.Description).HasMaxLength(2000);
            entity.HasIndex(x => x.AccountId);
            entity.HasIndex(x => x.ContractNumber);
        }
    }
}