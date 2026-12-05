using Mapster;
using CRM.OpportunityType.Features.CreatingOpportunityType.V1;

using CRM.OpportunityType.Features.GettingByIdOpportunityType.V1;

namespace CRM.OpportunityType.Features;
using CRM.Models;

public class OpportunityTypeMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<OpportunityType, GetByIdOpportunityTypeResult>().MapToConstructor(true);

        config.NewConfig<OpportunityType, OpportunityTypeResult>().MapToConstructor(true);

        config.NewConfig<CreateOpportunityType, OpportunityType>().MapToConstructor(true);
        config.NewConfig<OpportunityType, OpportunityTypeCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<OpportunityType, CreateOpportunityTypeResult>().MapToConstructor(true);
    }
}