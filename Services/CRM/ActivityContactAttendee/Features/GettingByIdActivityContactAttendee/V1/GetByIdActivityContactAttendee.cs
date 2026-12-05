using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityContactAttendee.Features.GettingByIdActivityContactAttendee.V1
{
    using CRM.Models;
    public record GetByIdActivityContactAttendee(Guid Id) : IQuery<GetByIdActivityContactAttendeeResult>;
    public record GetByIdActivityContactAttendeeResult(Guid Id, Guid? ActivityId, Guid? ContactId);
    public class GetByIdActivityContactAttendeeValidator : AbstractValidator<GetByIdActivityContactAttendee>
    {
        public GetByIdActivityContactAttendeeValidator()
        {
            RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetByIdActivityContactAttendeeHandler : IQueryHandler<GetByIdActivityContactAttendee, GetByIdActivityContactAttendeeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetByIdActivityContactAttendeeHandler> _logger;
        public GetByIdActivityContactAttendeeHandler(ApplicationDbContext context, ILogger<GetByIdActivityContactAttendeeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }
        public async System.Threading.Tasks.Task<GetByIdActivityContactAttendeeResult> Handle(GetByIdActivityContactAttendee request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdActivityContactAttendee), request);
            Guard.Against.Null(request, nameof(request));
            var entry = await _context.Set<ActivityContactAttendee>().FindAsync(request.Id, cancellationToken);
            if (entry == null)
            {
                throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
            }
            return _mapper.Map<GetByIdActivityContactAttendeeResult>(entry);
        }
    }
}