using Mapster;
using CRM.OpportunityStage.Features.CreatingOpportunityStage.V1;

using CRM.OpportunityStage.Features.GettingByIdOpportunityStage.V1;

namespace CRM.OpportunityStage.Features;
using CRM.Models;

public class OpportunityStageMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<OpportunityStage, GetByIdOpportunityStageResult>().MapToConstructor(true);

        config.NewConfig<OpportunityStage, OpportunityStageResult>().MapToConstructor(true);

        config.NewConfig<CreateOpportunityStage, OpportunityStage>().MapToConstructor(true);
        config.NewConfig<OpportunityStage, OpportunityStageCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<OpportunityStage, CreateOpportunityStageResult>().MapToConstructor(true);
    }
}