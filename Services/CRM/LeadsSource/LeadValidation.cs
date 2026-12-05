

namespace CRM.Leads
{
    using CRM.Models;
    using CRM.Data;

    using Microsoft.EntityFrameworkCore;
    using CRM.LeadsSource.Features.CreatingLeadSource.V1;
    using CRM.LeadsSource.Features.UpdatingLeadSource.V1;

    public interface ILeadSourceValidations
    {
        System.Threading.Tasks.Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks.Task AddValidation(CreateLeadSource request, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateLeadSource request, CancellationToken cancellationToken);
    }

    public record LeadSourceValidations : ILeadSourceValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<LeadSourceValidations> _logger;
        private readonly IMapper _mapper;

        public LeadSourceValidations(ApplicationDbContext context, ILogger<LeadSourceValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async System.Threading.Tasks.Task AddValidation(CreateLeadSource request, CancellationToken cancellationToken)
        {
            if (request.Id !=null)
            {
                var exists = await _context.Set<LeadSource>().AnyAsync(x => x.Id.Equals(request.Id), cancellationToken);
                if (exists)
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"Lead Id ({request.Id}) Already Exists ")
                    {
                        Errors = new Dictionary<string, string[]> { { nameof(request.Id), new[] { $"Lead Id ({request.Id}) Already Exists " } } }
                    };
                }
            }
        }

        public Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            throw new NotImplementedException();
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateLeadSource request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<LeadSource>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (request.Id!= null)
            {
                var exists = await _context.Set<LeadSource>().AnyAsync(x => x.Id.Equals(request.Id)&& !x.Id.Equals(request.Id), cancellationToken);

                if (exists)
                {
                    throw new BuildingBlocks.Exceptions.ConflictException($"Lead Id ({request.Id}) Already Exists ")
                    {
                        Errors = new Dictionary<string, string[]> { { nameof(request.Id), new[] { $"Lead Id ({request.Id}) Already Exists " } } }
                    };
                }
            }
        }

        

        
    }

    }
