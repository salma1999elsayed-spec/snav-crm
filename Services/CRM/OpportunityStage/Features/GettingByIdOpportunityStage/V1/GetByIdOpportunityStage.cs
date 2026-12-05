using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.OpportunityStage.Features.GettingByIdOpportunityStage.V1
{
    using CRM.Models;
    public record GetByIdOpportunityStage(Guid Id) : IQuery<OpportunityStageResult>;
    public record GetByIdOpportunityStageResult(string Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdOpportunityStageValidator : AbstractValidator<GetByIdOpportunityStage>
    {
        public GetByIdOpportunityStageValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdOpportunityStageHandler : IQueryHandler<GetByIdOpportunityStage, OpportunityStageResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdOpportunityStageHandler> _logger;

        public GetByIdOpportunityStageHandler(ApplicationDbContext context, ILogger<GetByIdOpportunityStageHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<OpportunityStageResult> Handle(GetByIdOpportunityStage request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdOpportunityStage), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<OpportunityStage>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<OpportunityStageResult>(entry);
        }
    }
}
