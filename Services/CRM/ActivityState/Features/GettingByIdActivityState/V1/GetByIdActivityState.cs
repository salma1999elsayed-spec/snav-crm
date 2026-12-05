using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityState.Features.GettingByIdActivityState.V1
{
    using CRM.Models;
    public record GetByIdActivityState(Guid Id) : IQuery<ActivityStateResult>;
    public record GetByIdActivityStateResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdActivityStateValidator : AbstractValidator<GetByIdActivityState>
    {
        public GetByIdActivityStateValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdActivityStateHandler : IQueryHandler<GetByIdActivityState, ActivityStateResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdActivityStateHandler> _logger;

        public GetByIdActivityStateHandler(ApplicationDbContext context, ILogger<GetByIdActivityStateHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ActivityStateResult> Handle(GetByIdActivityState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdActivityState), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<ActivityState>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<ActivityStateResult>(entry);
        }
    }
}
