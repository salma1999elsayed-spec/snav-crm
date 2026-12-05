using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.ActivityPriority
{
    using CRM.Models;
    using CRM.Data;
    using CRM.ActivityPriority.Features.CreatingActivityPriority.V1;
    using CRM.ActivityPriority.Features.UpdatingActivityPriority.V1;
    using CRM.ActivityPrioritys.Features.DeletingActivityPriority.V1;

    public interface IActivityPriorityValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateActivityPriority r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateActivityPriority r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteActivityPriority r, CancellationToken cancellationToken);
    }

    public record ActivityPriorityValidations : IActivityPriorityValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ActivityPriorityValidations> _logger;
        private readonly IMapper _mapper;
        public ActivityPriorityValidations(ApplicationDbContext context, ILogger<ActivityPriorityValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateActivityPriority request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<ActivityPriority>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"ActivityPriority Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"ActivityPriority Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateActivityPriority request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<ActivityPriority>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<ActivityPriority>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("ActivityPriority Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("ActivityPriority Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteActivityPriority request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<ActivityPriority>().FindAsync(request.Id, cancellationToken);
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
