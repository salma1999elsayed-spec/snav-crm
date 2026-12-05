using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityEmployeeAttendee.Features.GettingByIdActivityEmployeeAttendee.V1
{
    using CRM.Models;
    public record GetByIdActivityEmployeeAttendee(Guid Id) : IQuery<ActivityEmployeeAttendeeResult>;
    public record GetByIdActivityEmployeeAttendeeResult(Guid Id, Guid? ActivityId,
 Guid? UserId
);
    public class GetByIdActivityEmployeeAttendeeValidator : AbstractValidator<GetByIdActivityEmployeeAttendee>
    {
        public GetByIdActivityEmployeeAttendeeValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdActivityEmployeeAttendeeHandler : IQueryHandler<GetByIdActivityEmployeeAttendee, ActivityEmployeeAttendeeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdActivityEmployeeAttendeeHandler> _logger;

        public GetByIdActivityEmployeeAttendeeHandler(ApplicationDbContext context, ILogger<GetByIdActivityEmployeeAttendeeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<ActivityEmployeeAttendeeResult> Handle(GetByIdActivityEmployeeAttendee request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdActivityEmployeeAttendee), request);
            Guard.Against.Null(request, nameof(request));
         
            var entry = await _context.Set<ActivityEmployeeAttendee>().FindAsync(request.Id);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<ActivityEmployeeAttendeeResult>(entry);
        }
    }
}
