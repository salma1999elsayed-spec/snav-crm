using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.OpportunityStage
{
    using CRM.Models;
    using CRM.Data;
    using CRM.OpportunityStage.Features.CreatingOpportunityStage.V1;
    using CRM.OpportunityStage.Features.UpdatingOpportunityStage.V1;
    using CRM.OpportunityStages.Features.DeletingOpportunityStage.V1;

    public interface IOpportunityStageValidations   
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateOpportunityStage r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateOpportunityStage r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteOpportunityStage r, CancellationToken cancellationToken);
    }

    public record OpportunityStageValidations : IOpportunityStageValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<OpportunityStageValidations> _logger;
        private readonly IMapper _mapper;
        public OpportunityStageValidations(ApplicationDbContext context, ILogger<OpportunityStageValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateOpportunityStage request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<OpportunityStage>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"OpportunityStage Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"OpportunityStage Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateOpportunityStage request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<OpportunityStage>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<OpportunityStage>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("OpportunityStage Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("OpportunityStage Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteOpportunityStage request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<OpportunityStage>().FindAsync(request.Id, cancellationToken);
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
