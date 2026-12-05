// CRM/Role/EfConfig/EfConfigRole.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.Role.EfConfig
{
    using CRM.Models;
    public class EfConfigRole : DomainEfConfigBase<CRM.Models.Role>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.Role> entity)
        {
            base.Configure(entity);
            entity.Property(x => x.Name).IsRequired().HasMaxLength(100);
        }
    }
}