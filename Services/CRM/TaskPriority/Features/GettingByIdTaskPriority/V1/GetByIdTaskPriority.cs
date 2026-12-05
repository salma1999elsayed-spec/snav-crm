using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.TaskPriority.Features.GettingByIdTaskPriority.V1
{
    using CRM.Models;
    public record GetByIdTaskPriority(Guid Id) : IQuery<TaskPriorityResult>;
    public record GetByIdTaskPriorityResult(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  );
    public class GetByIdTaskPriorityValidator : AbstractValidator<GetByIdTaskPriority>
    {
        public GetByIdTaskPriorityValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdTaskPriorityHandler : IQueryHandler<GetByIdTaskPriority, TaskPriorityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdTaskPriorityHandler> _logger;

        public GetByIdTaskPriorityHandler(ApplicationDbContext context, ILogger<GetByIdTaskPriorityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<TaskPriorityResult> Handle(GetByIdTaskPriority request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdTaskPriority), request);
            Guard.Against.Null(request, nameof(request));
if (request.Id == Guid.Empty)
    throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");
            var entry = await _context.Set<TaskPriority>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<TaskPriorityResult>(entry);
        }
    }
}
