using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Queue.Features.GettingAllQueue.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllQueue(bool? ActiveOnly) : IQuery<System.Collections.Generic.List<QueueResult>>;

public class GetAllQueueHandler : IQueryHandler<GetAllQueue, System.Collections.Generic.List<QueueResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllQueueHandler> _logger;
    public GetAllQueueHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllQueueHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<QueueResult>> Handle(GetAllQueue request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Queue>().AsQueryable();
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<QueueResult>>(entries);
    }
}