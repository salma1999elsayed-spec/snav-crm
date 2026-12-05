using Mapster;
using CRM.ActivityType.Features.CreatingActivityType.V1;

using CRM.ActivityType.Features.GettingByIdActivityType.V1;

namespace CRM.ActivityType.Features;
using CRM.Models;

public class ActivityTypeMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<ActivityType, GetByIdActivityTypeResult>().MapToConstructor(true);

        config.NewConfig<ActivityType, ActivityTypeResult>().MapToConstructor(true);

        config.NewConfig<CreateActivityType, ActivityType>().MapToConstructor(true);
        config.NewConfig<ActivityType, ActivityTypeCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<ActivityType, CreateActivityTypeResult>().MapToConstructor(true);
    }
}