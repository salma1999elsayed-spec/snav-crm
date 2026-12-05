using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AccountLifecycleStatus.Features.GettingAllAccountLifecycleStatus.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllAccountLifecycleStatus() : IQuery<List<AccountLifecycleStatusResult>>;

public class GetAllAccountLifecycleStatusHandler : IQueryHandler<GetAllAccountLifecycleStatus, List<AccountLifecycleStatusResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllAccountLifecycleStatusHandler> _logger;
    public GetAllAccountLifecycleStatusHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllAccountLifecycleStatusHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<AccountLifecycleStatusResult>> Handle(GetAllAccountLifecycleStatus request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.AccountLifecycleStatus>().ToListAsync(cancellationToken);
        return _mapper.Map<List<AccountLifecycleStatusResult>>(entries);
    }
}