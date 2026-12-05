// CRM/DiscountApproval/EfConfig/EfConfigDiscountApproval.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.DiscountApproval.EfConfig
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public class EfConfigDiscountApproval : DomainEfConfigBase<CRM.Models.DiscountApproval>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.DiscountApproval> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.DiscountPercent).HasColumnType("decimal(5,2)");
        }
    }
}