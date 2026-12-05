using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AccountLifecycleStatus.Features.GettingByIdAccountLifecycleStatus.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdAccountLifecycleStatus(Guid Id) : IQuery<AccountLifecycleStatusResult>;

public class GetByIdAccountLifecycleStatusHandler : IQueryHandler<GetByIdAccountLifecycleStatus, AccountLifecycleStatusResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdAccountLifecycleStatusHandler> _logger;
    public GetByIdAccountLifecycleStatusHandler(ApplicationDbContext context, ILogger<GetByIdAccountLifecycleStatusHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<AccountLifecycleStatusResult> Handle(GetByIdAccountLifecycleStatus request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.AccountLifecycleStatus>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<AccountLifecycleStatusResult>(entry);
    }
}