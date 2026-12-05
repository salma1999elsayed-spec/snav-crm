using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ActivityLeadAttendee.Features.GettingAllActivityLeadAttendee.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllActivityLeadAttendee(Guid? ActivityId, Guid? LeadId) : IQuery<System.Collections.Generic.List<ActivityLeadAttendeeResult>>;

public class GetAllActivityLeadAttendeeHandler : IQueryHandler<GetAllActivityLeadAttendee, System.Collections.Generic.List<ActivityLeadAttendeeResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllActivityLeadAttendeeHandler> _logger;
    public GetAllActivityLeadAttendeeHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllActivityLeadAttendeeHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<ActivityLeadAttendeeResult>> Handle(GetAllActivityLeadAttendee request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.ActivityLeadAttendee>().AsQueryable();
        if (request.ActivityId.HasValue)
            query = query.Where(x => x.ActivityId == request.ActivityId.Value);
        if (request.LeadId.HasValue)
            query = query.Where(x => x.LeadId == request.LeadId.Value);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<ActivityLeadAttendeeResult>>(entries);
    }
}