using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.Activity.Features.GettingByIdActivity.V1
{
    using CRM.Models;
    using Microsoft.EntityFrameworkCore;

    public record GetByIdActivity(Guid Id) : IQuery<ActivityResult>;
    public record GetByIdActivityResult(Guid Id,

         string? Code, string? Description, string? ArabicDescription, Guid? ActivityTypeId, Guid? ActivityStateId, Guid? ActivityPriorityId, Guid? AccountId, DateTime? StartDateTime, DateTime? EndDateTime, bool? AllDay, string? Subject, string? Agenda, string? Summary, string? Result, string? Interest, string? NextSteps, DateTime? NextIntermediateDate, string? ActionPoints
        
        );
    public class GetByIdActivityValidator : AbstractValidator<GetByIdActivity>
    {
        public GetByIdActivityValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdActivityHandler : IQueryHandler<GetByIdActivity, ActivityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdActivityHandler> _logger;

        public GetByIdActivityHandler(ApplicationDbContext context, ILogger<GetByIdActivityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ActivityResult> Handle(GetByIdActivity request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdActivity), request);
            Guard.Against.Null(request, nameof(request));
            if (request.Id == Guid.Empty)
                throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");

            var entry = await _context.Set<Activity>().Include(t => t.Account).Include(t => t.ActivityPriority).Include(t => t.ActivityState).Include(t => t.ActivityType).Where(t=>t.Id==request.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<ActivityResult>(entry);
        }
    }
}
