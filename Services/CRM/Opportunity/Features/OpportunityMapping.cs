using Mapster;
using CRM.Opportunity.Features.CreatingOpportunity.V1;
using CRM.Opportunity.Features.GettingByIdOpportunity.V1;
namespace CRM.Opportunity.Features;
using App.Grpc.Protobuf.CRM.Opportunity.v1.DTO;
using CRM.Models;
using CRM.Opportunity.Features.UpdatingOpportunity.V1;
using CRM.Opportunity.Features.UpdatingStateOpportunity.V1;

public class OpportunityMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Opportunity, GetByIdOpportunityResult>().MapToConstructor(true);

        config.NewConfig<Opportunity, OpportunityResult>()
            .Map(dest => dest.OpportunityState, src => src.OpportunityState.Name)
            .MapToConstructor(true);
        config.NewConfig<UpdateOpportunity, Opportunity>().MapToConstructor(true).IgnoreNullValues(true);
        config.NewConfig<Opportunity, UpdateOpportunity>().MapToConstructor(true).IgnoreNullValues(true);
        config.NewConfig<CreateOpportunity, Opportunity>().MapToConstructor(true);
        config.NewConfig<Opportunity, OpportunityCreatedDomainEvent>().MapToConstructor(true);
        //config.NewConfig<Opportunity, CreateOpportunityResult>().MapToConstructor(true);
        config.NewConfig<OpportunityResult, OpportunityResponse>()
            .Map(dest => dest.Account, src => src.Account.Description)
            .Map(dest => dest.OpportunityType, src => src.OpportunityType.Description)
            .Map(dest => dest.OpportunityStage, src => src.OpportunityStage.Description)
            .Map(dest => dest.Sector, src => src.Sector.Description)
            .Map(des => des.CreatedAt,
            src => src.CreatedAt.HasValue
                    ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(src.CreatedAt.Value.ToUniversalTime())
                    : null)
            .MapToConstructor(true); 
        //config.NewConfig<UpdateOpportunityResult, OpportunityResponse>()
        //    .Map(dest => dest.Account, src => src.Account.Description)
        //    .Map(dest => dest.OpportunityType, src => src.OpportunityType.Description)
        //    .Map(dest => dest.OpportunityStage, src => src.OpportunityStage.Description)
        //    .Map(dest => dest.Sector, src => src.Sector.Description)
            
        //    .MapToConstructor(true);

    }
}