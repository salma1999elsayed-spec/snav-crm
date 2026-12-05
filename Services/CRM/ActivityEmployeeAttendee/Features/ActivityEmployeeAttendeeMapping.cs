using Mapster;
using CRM.ActivityEmployeeAttendee.Features.CreatingActivityEmployeeAttendee.V1;

using CRM.ActivityEmployeeAttendee.Features.GettingByIdActivityEmployeeAttendee.V1;

namespace CRM.ActivityEmployeeAttendee.Features;
using CRM.Models;

public class ActivityEmployeeAttendeeMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<ActivityEmployeeAttendee, GetByIdActivityEmployeeAttendeeResult>().MapToConstructor(true);

        config.NewConfig<ActivityEmployeeAttendee, ActivityEmployeeAttendeeResult>().MapToConstructor(true);

        config.NewConfig<CreateActivityEmployeeAttendee, ActivityEmployeeAttendee>().MapToConstructor(true);
        config.NewConfig<ActivityEmployeeAttendee, ActivityEmployeeAttendeeCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<ActivityEmployeeAttendee, CreateActivityEmployeeAttendeeResult>().MapToConstructor(true);
    }
}