using Mapster;
using CRM.LeadsSource.Features.CreatingLeadSource.V1;


namespace CRM.LeadsSource.Features;
 using CRM.Models;
public class LeadSourceMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<LeadSource, LeadSourceResult>().MapToConstructor(true);

        config.NewConfig<CreateLeadSource, LeadSource>().MapToConstructor(true);
        config.NewConfig<LeadSource, LeadSourceCreatedDomainEvent>().MapToConstructor(true);
    }
}