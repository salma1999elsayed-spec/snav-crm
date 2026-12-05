using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
namespace CRM.ActivityContactAttendee.Features.GettingAllActivityContactAttendee.V1
{
    using CRM.Models;
    public record GetAllActivityContactAttendee(Guid? ActivityId, Guid? ContactId) : IQuery<GetAllActivityContactAttendeeResult>;
    public record ActivityContactAttendeeItemDto(Guid Id, Guid? ActivityId, Guid? ContactId);
    public record GetAllActivityContactAttendeeResult(List<ActivityContactAttendeeItemDto> Items);
    public class GetAllActivityContactAttendeeValidator : AbstractValidator<GetAllActivityContactAttendee>
    {
        public GetAllActivityContactAttendeeValidator()
        {
        }
    }
    public class GetAllActivityContactAttendeeHandler : IQueryHandler<GetAllActivityContactAttendee, GetAllActivityContactAttendeeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllActivityContactAttendeeHandler> _logger;
        public GetAllActivityContactAttendeeHandler(ApplicationDbContext context, ILogger<GetAllActivityContactAttendeeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }
        public async System.Threading.Tasks.Task<GetAllActivityContactAttendeeResult> Handle(GetAllActivityContactAttendee request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllActivityContactAttendee), request);
            Guard.Against.Null(request, nameof(request));

            var query = _context.Set<ActivityContactAttendee>().AsQueryable();
            if (request.ActivityId.HasValue)
                query = query.Where(x => x.ActivityId == request.ActivityId.Value);
            if (request.ContactId.HasValue)
                query = query.Where(x => x.ContactId == request.ContactId.Value);

            var entries = (await query.ToListAsync(cancellationToken)).Select(f => _mapper.Map<ActivityContactAttendeeItemDto>(f)).ToList();
            return new GetAllActivityContactAttendeeResult(entries);
        }
    }
}