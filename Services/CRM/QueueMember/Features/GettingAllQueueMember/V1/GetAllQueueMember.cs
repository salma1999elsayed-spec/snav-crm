using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.QueueMember.Features.GettingAllQueueMember.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllQueueMember(Guid? QueueId) : IQuery<System.Collections.Generic.List<QueueMemberResult>>;

public class GetAllQueueMemberHandler : IQueryHandler<GetAllQueueMember, System.Collections.Generic.List<QueueMemberResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllQueueMemberHandler> _logger;
    public GetAllQueueMemberHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllQueueMemberHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<QueueMemberResult>> Handle(GetAllQueueMember request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.QueueMember>().AsQueryable();
        if (request.QueueId.HasValue)
            query = query.Where(x => x.QueueId == request.QueueId.Value);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<QueueMemberResult>>(entries);
    }
}