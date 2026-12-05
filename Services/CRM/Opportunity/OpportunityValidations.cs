using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.Opportunity
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Opportunity.Features.CreatingOpportunity.V1;
    using CRM.Opportunity.Features.UpdatingOpportunity.V1;
    using CRM.Opportunitys.Features.DeletingOpportunity.V1;

    public interface IOpportunityValidations   
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateOpportunity r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateOpportunity r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteOpportunity r, CancellationToken cancellationToken);
    }

    public record OpportunityValidations : IOpportunityValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<OpportunityValidations> _logger;
        private readonly IMapper _mapper;
        public OpportunityValidations(ApplicationDbContext context, ILogger<OpportunityValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateOpportunity request, CancellationToken cancellationToken)
        {
            //if (!request.Description.IsNullOrEmpty())
            //{
            //    var _Exists = (await _context.Set<Opportunity>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
            //    if (_Exists is not null)
            //        throw new BuildingBlocks.Exceptions.ConflictException($"Opportunity Code ({request.Code}) Already Exists ") 
            //        { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"Opportunity Code ({request.Code}) Already Exists ") } } } };
            //}
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateOpportunity request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Opportunity>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            //if (!request.Description.IsNullOrEmpty())
            //{
            //    var _Exists = (await _context.Set<Opportunity>().Where(x => x.Code == request.Code 
            //    //&& request.Id != x.Id
                
            //    ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

            //    if (_Exists is not null)
            //    {
            //        if (_Exists.Id!=request.Id)
            //        {
            //            throw new BuildingBlocks.Exceptions.ConflictException("Opportunity Code (" + request.Code + ") Already Exists")
            //            {
            //                Errors = new Dictionary<string, string[]>
            //        { { nameof( request.Description), new[] { ("Opportunity Code (" + request.Code     + ") Already Exists") } } }
            //            };
            //        }
                 

            //    }
                  
            //}
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteOpportunity request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Opportunity>().FindAsync(request.Id, cancellationToken);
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
