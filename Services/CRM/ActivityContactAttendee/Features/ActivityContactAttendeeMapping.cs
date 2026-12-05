using Mapster;
using CRM.ActivityContactAttendee.Features.CreatingActivityContactAttendee.V1;
using CRM.ActivityContactAttendee.Features.GettingByIdActivityContactAttendee.V1;
namespace CRM.ActivityContactAttendee.Features;
using CRM.Models;
public class ActivityContactAttendeeMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<ActivityContactAttendee, GetByIdActivityContactAttendeeResult>().MapToConstructor(true);
        config.NewConfig<ActivityContactAttendee, ActivityContactAttendeeCreatedDomainEvent>().MapToConstructor(true);
    }
}