// CRM/OpportunityContactRole/EfConfig/EfConfigOpportunityContactRole.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.OpportunityContactRole.EfConfig
{
    using CRM.Models;
    public class EfConfigOpportunityContactRole : DomainEfConfigBase<CRM.Models.OpportunityContactRole>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.OpportunityContactRole> entity)
        {
            base.Configure(entity);
            entity.Navigation(e => e.Contact).AutoInclude();
        }
    }
}