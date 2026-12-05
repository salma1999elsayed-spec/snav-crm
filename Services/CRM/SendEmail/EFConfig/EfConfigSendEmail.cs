

using BuildingBlocks.Persistence.EfConfig;
using Microsoft.EntityFrameworkCore.Metadata.Builders;


namespace CRM.SendEmail.EFConfig
{
    public class EfConfigSendEmail : DomainEfConfigBase<Models.SendEmail>
    {
        public override void Configure(EntityTypeBuilder<Models.SendEmail> entity)
        {
            base.Configure(entity);
        }
    }
}


