using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Opportunity.Features.GettingByIdOpportunity.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdOpportunity(Guid Id) : IQuery<OpportunityResult>;
    public record GetByIdOpportunityResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdOpportunityValidator : AbstractValidator<GetByIdOpportunity>
    {
        public GetByIdOpportunityValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdOpportunityHandler : IQueryHandler<GetByIdOpportunity, OpportunityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdOpportunityHandler> _logger;

        public GetByIdOpportunityHandler(ApplicationDbContext context, ILogger<GetByIdOpportunityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<OpportunityResult> Handle(GetByIdOpportunity request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdOpportunity), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<Opportunity>()
                .Include(t => t.OpportunityType).Include(t => t.Account)
                .Include(t => t.OpportunityStage)
                .Include(t => t.Sector)
                .Include(s => s.OpportunityState)


                .Where(t=>t.Id==request.Id).FirstOrDefaultAsync();
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            var result = _mapper.Map<OpportunityResult>(entry);
            result.ContactRoleItems = await CRM.Opportunity.OpportunityPrimaryContact.ListAsync(_context, entry.Id, cancellationToken);
            return result;
        }
    }
}
