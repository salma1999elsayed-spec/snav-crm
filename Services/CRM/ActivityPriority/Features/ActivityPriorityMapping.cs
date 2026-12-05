using Mapster;
using CRM.ActivityPriority.Features.CreatingActivityPriority.V1;

using CRM.ActivityPriority.Features.GettingByIdActivityPriority.V1;

namespace CRM.ActivityPriority.Features;
using CRM.Models;

public class ActivityPriorityMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<ActivityPriority, GetByIdActivityPriorityResult>().MapToConstructor(true);

        config.NewConfig<ActivityPriority, ActivityPriorityResult>().MapToConstructor(true);

        config.NewConfig<CreateActivityPriority, ActivityPriority>().MapToConstructor(true);
        config.NewConfig<ActivityPriority, ActivityPriorityCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<ActivityPriority, CreateActivityPriorityResult>().MapToConstructor(true);
    }
}