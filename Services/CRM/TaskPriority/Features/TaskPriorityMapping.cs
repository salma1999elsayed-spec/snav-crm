using Mapster;
using CRM.TaskPriority.Features.CreatingTaskPriority.V1;

using CRM.TaskPriority.Features.GettingByIdTaskPriority.V1;

namespace CRM.TaskPriority.Features;
using CRM.Models;

public class TaskPriorityMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<TaskPriority, GetByIdTaskPriorityResult>().MapToConstructor(true);

        config.NewConfig<TaskPriority, TaskPriorityResult>().MapToConstructor(true);

        config.NewConfig<CreateTaskPriority, TaskPriority>().MapToConstructor(true);
        config.NewConfig<TaskPriority, TaskPriorityCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<TaskPriority, CreateTaskPriorityResult>().MapToConstructor(true);
    }
}