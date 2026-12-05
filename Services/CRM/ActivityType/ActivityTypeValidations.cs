using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.ActivityType
{
    using CRM.Models;
    using CRM.Data;
    using CRM.ActivityType.Features.CreatingActivityType.V1;
    using CRM.ActivityType.Features.UpdatingActivityType.V1;
    using CRM.ActivityTypes.Features.DeletingActivityType.V1;

    public interface IActivityTypeValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateActivityType r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateActivityType r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteActivityType r, CancellationToken cancellationToken);
    }

    public record ActivityTypeValidations : IActivityTypeValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ActivityTypeValidations> _logger;
        private readonly IMapper _mapper;
        public ActivityTypeValidations(ApplicationDbContext context, ILogger<ActivityTypeValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateActivityType request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<ActivityType>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"ActivityType Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"ActivityType Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateActivityType request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<ActivityType>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<ActivityType>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("ActivityType Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("ActivityType Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteActivityType request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<ActivityType>().FindAsync(request.Id, cancellationToken);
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
