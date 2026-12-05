
    using App.Grpc.Protobuf.crm.opportunitystate.v1.DTO;
    using Mapster;


    namespace CRM.OpportunityState.Features;

    public class OpportunityStateMapping : IRegister
    {
        public void Register(TypeAdapterConfig config)
        {
            config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
            config.NewConfig<OpportunityStateResult, OpportunityStateResponse>().MapToConstructor(true);

        }
    }



    