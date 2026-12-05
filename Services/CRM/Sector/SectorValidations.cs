using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.Sector
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Sector.Features.CreatingSector.V1;
    using CRM.Sector.Features.UpdatingSector.V1;
    using CRM.Sectors.Features.DeletingSector.V1;

    public interface ISectorValidations   
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateSector r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateSector r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteSector r, CancellationToken cancellationToken);
    }

    public record SectorValidations : ISectorValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<SectorValidations> _logger;
        private readonly IMapper _mapper;
        public SectorValidations(ApplicationDbContext context, ILogger<SectorValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateSector request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<Sector>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"Sector Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"Sector Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateSector request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Sector>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<Sector>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("Sector Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("Sector Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteSector request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Sector>().FindAsync(request.Id, cancellationToken);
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
