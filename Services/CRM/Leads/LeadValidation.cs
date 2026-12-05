using CRM.Data;
using CRM.Leads.Features.CreatingLead.V1;
using CRM.Leads.Features.UpdatingLead.V1;
namespace CRM.Leads
{
    using CRM.Models;
    using CRM.Data;
    using CRM.Leads.Features.CreatingLead.V1;
    using CRM.Leads.Features.UpdatingLead.V1;
    using CRM.Leads.Features.GettingByIdLead.V1;
    using Microsoft.EntityFrameworkCore;
    using CRM.Leads.Features.LeadChangeStatus.V1;
    using CRM.Shared;
    public interface ILeadValidations
    {
        System.Threading.Tasks.Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks.Task AddValidation(CreateLead request, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateLead request, CancellationToken cancellationToken);
        System.Threading.Tasks.Task StateUpdateValidation(ChangeLeadStatus request, CancellationToken cancellationToken);
    }
    public record LeadValidations : ILeadValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<LeadValidations> _logger;
        private readonly IMapper _mapper;
        private readonly IHelperMethod _heplerMethod;
        public LeadValidations(ApplicationDbContext context, ILogger<LeadValidations> logger, IMapper mapper, IHelperMethod heplerMethod)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _heplerMethod = heplerMethod;
        }
        public async System.Threading.Tasks.Task AddValidation(CreateLead request, CancellationToken cancellationToken)
        {
            if (request.AccountId.HasValue && request.AccountId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.Account>(request.AccountId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.AccountId), new[] { ($"There is NO Account with this Id ({request.AccountId})") } } }
                };
            }
            if (request.LeadTypeId.HasValue && request.LeadTypeId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.LeadType>(request.LeadTypeId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead Type with this Id ({request.LeadTypeId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.LeadTypeId), new[] { ($"There is NO Lead Type with this Id ({request.LeadTypeId})") } } }
                };
            }
            if (request.LeadSourceId.HasValue && request.LeadSourceId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.LeadSource>(request.LeadSourceId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead Source with this Id ({request.LeadSourceId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.LeadSourceId), new[] { ($"There is NO Lead Source with this Id ({request.LeadSourceId})") } } }
                };
            }
            if (request.LeadStateId.HasValue && request.LeadStateId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.LeadState>(request.LeadStateId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead State with this Id ({request.LeadStateId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.LeadStateId), new[] { ($"There is NO Lead State with this Id ({request.LeadStateId})") } } }
                };
            }
        }
        public Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            throw new NotImplementedException();
        }
        public async System.Threading.Tasks.Task UpdateValidation(UpdateLead request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Lead>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
            if (request.AccountId.HasValue && request.AccountId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.Account>(request.AccountId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Account with this Id ({request.AccountId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.AccountId), new[] { ($"There is NO Account with this Id ({request.AccountId})") } } }
                };
            }
            if (request.LeadTypeId.HasValue && request.LeadTypeId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.LeadType>(request.LeadTypeId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead Type with this Id ({request.LeadTypeId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.LeadTypeId), new[] { ($"There is NO Lead Type with this Id ({request.LeadTypeId})") } } }
                };
            }
            if (request.LeadSourceId.HasValue && request.LeadSourceId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.LeadSource>(request.LeadSourceId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead Source with this Id ({request.LeadSourceId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.LeadSourceId), new[] { ($"There is NO Lead Source with this Id ({request.LeadSourceId})") } } }
                };
            }
            if (request.LeadStateId.HasValue && request.LeadStateId.Value != Guid.Empty && !await _heplerMethod.CheckExistenceAsync<CRM.Models.LeadState>(request.LeadStateId.Value))
            {
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead State with this Id ({request.LeadStateId})")
                {
                    Errors = new Dictionary<string, string[]>
                { { nameof(request.LeadStateId), new[] { ($"There is NO Lead State with this Id ({request.LeadStateId})") } } }
                };
            }
        }
        async System.Threading.Tasks.Task ILeadValidations.StateUpdateValidation(ChangeLeadStatus request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<Lead>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
        }
    }
}