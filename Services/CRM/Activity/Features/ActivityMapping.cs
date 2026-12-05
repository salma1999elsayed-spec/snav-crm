using Mapster;
using CRM.Activity.Features.CreatingActivity.V1;

using CRM.Activity.Features.GettingByIdActivity.V1;

namespace CRM.Activity.Features;

using App.Grpc.Protobuf.CRM.Activity.v1.DTO;
using BuildingBlocks.UtilsExtensions;
using CRM.Activity.Features.UpdatingActivity.V1;
using CRM.Models;

public class ActivityMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Activity, GetByIdActivityResult>().MapToConstructor(true);

        //config.NewConfig<CreateActivity, CreateActivityRequest>();
        //config.NewConfig<CreateActivityRequest, CreateActivity>() ;
        //config.NewConfig<UpdateActivity, UpdateActivityRequest>() ;
        //config.NewConfig<UpdateActivityRequest, UpdateActivity>() ;
        config.NewConfig<Activity, ActivityResult>().MapToConstructor(true);

        config.NewConfig<CreateActivity, Activity>().MapToConstructor(true);
        config.NewConfig<Activity, ActivityCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<Activity, CreateActivityResult>().MapToConstructor(true);
        config.NewConfig<ActivityResult, ActivityResponse>()
            .Map(dest => dest.CreatedAt, src => src.CreatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.StartDateTime, src => src.StartDateTime.HasValue ? src.StartDateTime.Value.ToProtobufTimestampForceUtc() : null)
            .Map(dest => dest.EndDateTime, src => src.EndDateTime.HasValue ? src.EndDateTime.Value.ToProtobufTimestampForceUtc() : null)
            .Map(dest => dest.NextIntermediateDate, src => src.NextIntermediateDate.HasValue ? src.NextIntermediateDate.Value.ToProtobufTimestampForceUtc() : null)
            .Map(dest => dest.ReminderAt, src => src.ReminderAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.ReminderAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.Account, src => src.Account.Description)
            .Map(dest => dest.ActivityState, src => src.ActivityState.Description)
            .Map(dest => dest.ActivityPriority, src => src.ActivityPriority.Description)
            .Map(dest => dest.ActivityType, src => src.ActivityType.Description)
            .MapToConstructor(true);

    }
}