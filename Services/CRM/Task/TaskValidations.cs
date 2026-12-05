using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
namespace CRM.Task
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Task.Features.CreatingTask.V1;
    using CRM.Task.Features.UpdatingTask.V1;
    using CRM.Tasks.Features.DeletingTask.V1;
    using CRM.Shared;
    public interface ITaskValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks.Task AddValidation(CreateTask r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateTask r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteTask r, CancellationToken cancellationToken);
    }
    public record TaskValidations : ITaskValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<TaskValidations> _logger;
        private readonly IMapper _mapper;
        private readonly IHelperMethod _helperMethod;
        public TaskValidations(ApplicationDbContext context, ILogger<TaskValidations> logger, IMapper mapper, IHelperMethod helperMethod)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _helperMethod = helperMethod;
        }

        public async System.Threading.Tasks.Task AddValidation(CreateTask request, CancellationToken cancellationToken)
        {
            if (request.ActivityId.HasValue && !await _helperMethod.CheckExistenceAsync<CRM.Models.Activity>(request.ActivityId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Activity with this Id ({request.ActivityId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityId), new[] { ($"There is NO Activity with this Id ({request.ActivityId})") } } }
                };
            }
            if (request.TaskPriorityId.HasValue && !await _helperMethod.CheckExistenceAsync<CRM.Models.TaskPriority>(request.TaskPriorityId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO TaskPriority with this Id ({request.TaskPriorityId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.TaskPriorityId), new[] { ($"There is NO TaskPriority with this Id ({request.TaskPriorityId})") } } }
                };
            }
        }
        public async System.Threading.Tasks.Task UpdateValidation(UpdateTask request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Task>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
            if (request.ActivityId.HasValue && !await _helperMethod.CheckExistenceAsync<CRM.Models.Activity>(request.ActivityId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Activity with this Id ({request.ActivityId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityId), new[] { ($"There is NO Activity with this Id ({request.ActivityId})") } } }
                };
            }
            if (request.TaskPriorityId.HasValue && !await _helperMethod.CheckExistenceAsync<CRM.Models.TaskPriority>(request.TaskPriorityId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO TaskPriority with this Id ({request.TaskPriorityId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.TaskPriorityId), new[] { ($"There is NO TaskPriority with this Id ({request.TaskPriorityId})") } } }
                };
            }
        }
        public async System.Threading.Tasks.Task DeleteValidation(DeleteTask request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Task>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
        }
        public async Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            return false;
        }
    }
}