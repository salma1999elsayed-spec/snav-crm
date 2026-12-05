using Mapster;
using CRM.LeadType.Features.CreatingLeadType.V1;


namespace CRM.LeadType.Features;

using CRM.LeadType.Features.UpdatingLeadType.V1;
using CRM.Models;
public class LeadTypeMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<LeadType, LeadTypesResult>().MapToConstructor(true);

        config.NewConfig<CreateLeadType, LeadType>().MapToConstructor(true);
        config.NewConfig<CreateLeadType, LeadTypesResult>().MapToConstructor(true);
        config.NewConfig<UpdateLeadType, LeadTypesResult>().MapToConstructor(true);
    }
}