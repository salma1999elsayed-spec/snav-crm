using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ActivityLeadAttendee.Features.GettingByIdActivityLeadAttendee.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdActivityLeadAttendee(Guid Id) : IQuery<ActivityLeadAttendeeResult>;

public class GetByIdActivityLeadAttendeeHandler : IQueryHandler<GetByIdActivityLeadAttendee, ActivityLeadAttendeeResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdActivityLeadAttendeeHandler> _logger;
    public GetByIdActivityLeadAttendeeHandler(ApplicationDbContext context, ILogger<GetByIdActivityLeadAttendeeHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<ActivityLeadAttendeeResult> Handle(GetByIdActivityLeadAttendee request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.ActivityLeadAttendee>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<ActivityLeadAttendeeResult>(entry);
    }
}