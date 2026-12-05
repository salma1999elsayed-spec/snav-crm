// CRM/Case/Features/GettingAllCase/V1/GetAllCase.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Case.Features.GettingAllCase.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllCase(Guid? AccountId, Guid? ContactId, string? Status) : IQuery<System.Collections.Generic.List<CaseResult>>;

public class GetAllCaseHandler : IQueryHandler<GetAllCase, System.Collections.Generic.List<CaseResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllCaseHandler> _logger;
    public GetAllCaseHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllCaseHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CaseResult>> Handle(GetAllCase request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Case>().Include(x => x.Account).Include(x => x.Contact).AsQueryable();
        if (request.AccountId.HasValue) query = query.Where(x => x.AccountId == request.AccountId.Value);
        if (request.ContactId.HasValue) query = query.Where(x => x.ContactId == request.ContactId.Value);
        if (!string.IsNullOrWhiteSpace(request.Status)) query = query.Where(x => x.Status == request.Status);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<CaseResult>>(entries);
    }
}