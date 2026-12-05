using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
namespace CRM.Activity
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Activity.Features.CreatingActivity.V1;
    using CRM.Activity.Features.UpdatingActivity.V1;
    using CRM.Activitys.Features.DeletingActivity.V1;
    using CRM.Shared;
    public interface IActivityValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks.Task AddValidation(CreateActivity r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateActivity r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteActivity r, CancellationToken cancellationToken);
    }
    public record ActivityValidations : IActivityValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ActivityValidations> _logger;
        private readonly IMapper _mapper;
        private readonly IHelperMethod _heplerMethod;
        public ActivityValidations(ApplicationDbContext context, ILogger<ActivityValidations> logger, IMapper mapper, IHelperMethod heplerMethod)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _heplerMethod = heplerMethod;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateActivity request, CancellationToken cancellationToken)
        {
            // Check Account (optional)
            if (request.AccountId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.Account>(request.AccountId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.AccountId), new[] { ($"There is NO Account with this Id ({request.AccountId})") } } }
                };
            }
            // Check ActivityType (optional)
            if (request.ActivityTypeId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.ActivityType>(request.ActivityTypeId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO ActivityType with this Id ({request.ActivityTypeId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityTypeId), new[] { ($"There is NO ActivityType with this Id ({request.ActivityTypeId})") } } }
                };
            }
            // Check ActivityPriority (optional)
            if (request.ActivityPriorityId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.ActivityPriority>(request.ActivityPriorityId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO ActivityPriority with this Id ({request.ActivityPriorityId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityPriorityId), new[] { ($"There is NO ActivityPriority with this Id ({request.ActivityPriorityId})") } } }
                };
            }
            // Check ActivityState (optional)
            if (request.ActivityStateId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.ActivityState>(request.ActivityStateId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO ActivityState with this Id ({request.ActivityStateId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityStateId), new[] { ($"There is NO ActivityState with this Id ({request.ActivityStateId})") } } }
                };
            }
        }
        public async System.Threading.Tasks.Task UpdateValidation(UpdateActivity request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Activity>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
            if (request.AccountId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.Account>(request.AccountId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.AccountId), new[] { ($"There is NO Account with this Id ({request.AccountId})") } } }
                };
            }
            if (request.ActivityTypeId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.ActivityType>(request.ActivityTypeId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO ActivityType with this Id ({request.ActivityTypeId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityTypeId), new[] { ($"There is NO ActivityType with this Id ({request.ActivityTypeId})") } } }
                };
            }
            if (request.ActivityPriorityId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.ActivityPriority>(request.ActivityPriorityId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO ActivityPriority with this Id ({request.ActivityPriorityId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityPriorityId), new[] { ($"There is NO ActivityPriority with this Id ({request.ActivityPriorityId})") } } }
                };
            }
            if (request.ActivityStateId.HasValue && !await _heplerMethod.CheckExistenceAsync<CRM.Models.ActivityState>(request.ActivityStateId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO ActivityState with this Id ({request.ActivityStateId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.ActivityStateId), new[] { ($"There is NO ActivityState with this Id ({request.ActivityStateId})") } } }
                };
            }
        }
        public async System.Threading.Tasks.Task DeleteValidation(DeleteActivity request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Activity>().FindAsync(request.Id, cancellationToken);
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