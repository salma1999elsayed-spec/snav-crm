

using CRM.OpportunityState.Features.CreatingOpportunityState.V1;
using CRM.OpportunityState.Features.UpdatingOpportunityState.V1;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.OpportunityState
{

    public interface IOpportunityStateValidations
    {
        System.Threading.Tasks.Task AddValidation(CreateOpportunityState r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateOpportunityState r, CancellationToken cancellationToken);

    }
    public class OpportunityStateValidations : IOpportunityStateValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<OpportunityStateValidations> _logger;
        private readonly IMapper _mapper;

        public OpportunityStateValidations(ApplicationDbContext context, ILogger<OpportunityStateValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateOpportunityState request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Name))
            {
                var _Exists = (await _context.Set<Models.OpportunityState>().Where(x => x.Name == request.Name).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"The Data With Name ({request.Name}) is Already Exists")
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Name), new[] { ($"Section ({request.Name}) Already Exists ") } } } };
            }
        }


        public async System.Threading.Tasks.Task UpdateValidation(UpdateOpportunityState request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Models.OpportunityState>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with the ID: {request.Id}");
            }

            if (!string.IsNullOrEmpty(request.Name))
            {
                var _Exists = (await _context.Set<Models.OpportunityState>().Where(x => x.Name == request.Name).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                {
                    if (_Exists.Id != request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("English Name (" + request.Name + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                                { { nameof( request.Name), new[] { ("English Name (" + request.Name + ") Already Exists") } } }
                        };
                    }
                }
            }
        }
    }
}



