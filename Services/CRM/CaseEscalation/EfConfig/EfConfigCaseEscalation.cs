// CRM/CaseEscalation/EfConfig/EfConfigCaseEscalation.cs
using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
namespace CRM.CaseEscalation.EfConfig
{
    using CRM.Models;
    public class EfConfigCaseEscalation : DomainEfConfigBase<CRM.Models.CaseEscalation>
    {
        public override void Configure(EntityTypeBuilder<CRM.Models.CaseEscalation> entity)
        {
            base.Configure(entity);
        }
    }
}