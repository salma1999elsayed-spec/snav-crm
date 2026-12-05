using Mapster;
using CRM.ActivityState.Features.CreatingActivityState.V1;

using CRM.ActivityState.Features.GettingByIdActivityState.V1;

namespace CRM.ActivityState.Features;
using CRM.Models;

public class ActivityStateMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<ActivityState, GetByIdActivityStateResult>().MapToConstructor(true);

        config.NewConfig<ActivityState, ActivityStateResult>().MapToConstructor(true);

        config.NewConfig<CreateActivityState, ActivityState>().MapToConstructor(true);
        config.NewConfig<ActivityState, ActivityStateCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<ActivityState, CreateActivityStateResult>().MapToConstructor(true);
    }
}