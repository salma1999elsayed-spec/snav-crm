

    using BuildingBlocks.Persistence.EfConfig;
    using Microsoft.EntityFrameworkCore.Metadata.Builders;


    namespace CRM.OpportunityState.EFConfig
    {
        public class EfConfigOpportunityState : DomainEfConfigBase<Models.OpportunityState>
        {
            public override void Configure(EntityTypeBuilder<Models.OpportunityState> entity)
            {
                base.Configure(entity);
            }
        }
    }


    