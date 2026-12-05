using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.ActivityState
{
    using CRM.Models;
    using CRM.Data;
    using CRM.ActivityState.Features.CreatingActivityState.V1;
    using CRM.ActivityState.Features.UpdatingActivityState.V1;
    using CRM.ActivityStates.Features.DeletingActivityState.V1;

    public interface IActivityStateValidations
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateActivityState r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateActivityState r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteActivityState r, CancellationToken cancellationToken);
    }

    public record ActivityStateValidations : IActivityStateValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<ActivityStateValidations> _logger;
        private readonly IMapper _mapper;
        public ActivityStateValidations(ApplicationDbContext context, ILogger<ActivityStateValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateActivityState request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<ActivityState>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"ActivityState Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"ActivityState Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateActivityState request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<ActivityState>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<ActivityState>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("ActivityState Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("ActivityState Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteActivityState request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<ActivityState>().FindAsync(request.Id, cancellationToken);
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
