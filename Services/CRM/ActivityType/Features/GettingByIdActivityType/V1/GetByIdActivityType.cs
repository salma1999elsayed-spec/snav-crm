using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityType.Features.GettingByIdActivityType.V1
{
    using CRM.Models;
    public record GetByIdActivityType(Guid Id) : IQuery<ActivityTypeResult>;
    public record GetByIdActivityTypeResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdActivityTypeValidator : AbstractValidator<GetByIdActivityType>
    {
        public GetByIdActivityTypeValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdActivityTypeHandler : IQueryHandler<GetByIdActivityType, ActivityTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdActivityTypeHandler> _logger;

        public GetByIdActivityTypeHandler(ApplicationDbContext context, ILogger<GetByIdActivityTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ActivityTypeResult> Handle(GetByIdActivityType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdActivityType), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<ActivityType>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<ActivityTypeResult>(entry);
        }
    }
}
