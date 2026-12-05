using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityPriority.Features.GettingByIdActivityPriority.V1
{
    using CRM.Models;
    public record GetByIdActivityPriority(Guid Id) : IQuery<ActivityPriorityResult>;
    public record GetByIdActivityPriorityResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdActivityPriorityValidator : AbstractValidator<GetByIdActivityPriority>
    {
        public GetByIdActivityPriorityValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdActivityPriorityHandler : IQueryHandler<GetByIdActivityPriority, ActivityPriorityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdActivityPriorityHandler> _logger;

        public GetByIdActivityPriorityHandler(ApplicationDbContext context, ILogger<GetByIdActivityPriorityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ActivityPriorityResult> Handle(GetByIdActivityPriority request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdActivityPriority), request);
            Guard.Against.Null(request, nameof(request));
            if (request.Id == Guid.Empty)
                throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
           
            var entry = await _context.Set<ActivityPriority>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<ActivityPriorityResult>(entry);
        }
    }
}
