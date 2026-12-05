using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.OpportunityType.Features.GettingByIdOpportunityType.V1
{
    using CRM.Models;
    public record GetByIdOpportunityType(Guid Id) : IQuery<OpportunityTypeResult>;
    public record GetByIdOpportunityTypeResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdOpportunityTypeValidator : AbstractValidator<GetByIdOpportunityType>
    {
        public GetByIdOpportunityTypeValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdOpportunityTypeHandler : IQueryHandler<GetByIdOpportunityType, OpportunityTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdOpportunityTypeHandler> _logger;

        public GetByIdOpportunityTypeHandler(ApplicationDbContext context, ILogger<GetByIdOpportunityTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<OpportunityTypeResult> Handle(GetByIdOpportunityType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdOpportunityType), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<OpportunityType>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<OpportunityTypeResult>(entry);
        }
    }
}
