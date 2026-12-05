using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.OpportunityType
{
    using CRM.Models;
    using CRM.Data;
    using CRM.OpportunityType.Features.CreatingOpportunityType.V1;
    using CRM.OpportunityType.Features.UpdatingOpportunityType.V1;
    using CRM.OpportunityTypes.Features.DeletingOpportunityType.V1;

    public interface IOpportunityTypeValidations   
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateOpportunityType r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateOpportunityType r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteOpportunityType r, CancellationToken cancellationToken);
    }

    public record OpportunityTypeValidations : IOpportunityTypeValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<OpportunityTypeValidations> _logger;
        private readonly IMapper _mapper;
        public OpportunityTypeValidations(ApplicationDbContext context, ILogger<OpportunityTypeValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateOpportunityType request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<OpportunityType>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"OpportunityType Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"OpportunityType Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateOpportunityType request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<OpportunityType>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<OpportunityType>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("OpportunityType Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("OpportunityType Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteOpportunityType request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<OpportunityType>().FindAsync(request.Id, cancellationToken);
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
