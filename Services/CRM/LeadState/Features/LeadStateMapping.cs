using Mapster;
using CRM.LeadState.Features.CreatingLeadState.V1;


namespace CRM.LeadState.Features;

using CRM.LeadsState;
using CRM.Models;
public class LeadStateMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);


        config.NewConfig<CreateLeadState, LeadStateResult>().MapToConstructor(true);
        config.NewConfig<CreateLeadState, LeadState>().MapToConstructor(true);

        config.NewConfig<LeadState, LeadStateCreatedDomainEvent>().MapToConstructor(true);
    }
}