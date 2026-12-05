using Mapster;
using CRM.Task.Features.CreatingTask.V1;

using CRM.Task.Features.GettingByIdTask.V1;

namespace CRM.Task.Features;

using CRM.Task.Features.UpdatingTask.V1;
using CRM.Models;
using App.Grpc.Protobuf.CRM.Task.v1.DTO;

public class TaskMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Task, GetByIdTaskResult>().MapToConstructor(true);

        //config.NewConfig<CreateTask, CreateTaskRequest>();
        //config.NewConfig<CreateTaskRequest, CreateTask>() ;
        //config.NewConfig<UpdateTask, UpdateTaskRequest>() ;
        //config.NewConfig<UpdateTaskRequest, UpdateTask>() ;

        config.NewConfig<CreateTask, Task>().MapToConstructor(true);
        config.NewConfig<Task, TaskCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<Task, CreateTaskResult>().MapToConstructor(true);

        // A call is a task with a call result; the subtype says so in every list and record.
        config.NewConfig<Task, TaskResult>()
            .Map(dest => dest.TaskSubtype, src => ActivityThreads.SubtypeOf(src.CallDisposition))
            .MapToConstructor(true);

        config.NewConfig<TaskResult, TaskResponse>()
            .Map(dest => dest.CreatedAt, src => src.CreatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.TaskPriority, src => src.TaskPriority.Description)
            .Map(dest => dest.Activity, src => src.Activity.Description)
            // DateTime? has no conversion to Timestamp; Status, LeadId and the other ids are
            // strings on TaskResult and map to StringValue by themselves.
            .Map(dest => dest.CompletedDateTime,
                src => src.CompletedDateTime.HasValue
                    ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(src.CompletedDateTime.Value.ToUniversalTime())
                    : null)
            .Map(dest => dest.ReminderAt,
                src => src.ReminderAt.HasValue
                    ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.ReminderAt.Value, DateTimeKind.Utc))
                    : null)
            .MapToConstructor(true);
    }
}