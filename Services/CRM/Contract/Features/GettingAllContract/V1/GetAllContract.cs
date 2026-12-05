// CRM/Contract/Features/GettingAllContract/V1/GetAllContract.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Contract.Features.GettingAllContract.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Contracts, newest first: one account's or every account's, in a status ("Expired" is an Activated
/// contract past its end date), running at any time between From and To.
/// </summary>
public record GetAllContract(Guid? AccountId, string? Status, DateTime? From = null, DateTime? To = null)
    : IQuery<System.Collections.Generic.List<ContractResult>>;

public class GetAllContractHandler : IQueryHandler<GetAllContract, System.Collections.Generic.List<ContractResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllContractHandler> _logger;
    public GetAllContractHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllContractHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<ContractResult>> Handle(GetAllContract request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Contract>().AsNoTracking().AsQueryable();
        if (request.AccountId.HasValue) query = query.Where(x => x.AccountId == request.AccountId.Value);
        var today = DateTime.UtcNow.Date;
        if (request.Status == ContractStatuses.Expired)
            query = query.Where(x => x.Status == ContractStatuses.Activated && x.EndDate < today);
        else if (request.Status == ContractStatuses.Activated)
            query = query.Where(x => x.Status == ContractStatuses.Activated && (x.EndDate == null || x.EndDate >= today));
        else if (!string.IsNullOrWhiteSpace(request.Status))
            query = query.Where(x => x.Status == request.Status);
        if (request.From.HasValue)
        {
            var from = request.From.Value.Date;
            var to = (request.To ?? request.From).Value.Date;
            query = query.Where(x => (x.StartDate == null || x.StartDate <= to) && (x.EndDate == null || x.EndDate >= from));
        }
        var entries = await query
            .OrderByDescending(x => x.CreatedAt)
            .Select(x => new { Contract = x, AccountName = x.Account != null ? (x.Account.Name ?? x.Account.Description) : null })
            .ToListAsync(cancellationToken);
        return entries.Select(e => _mapper.Map<ContractResult>(e.Contract) with { AccountName = e.AccountName }).ToList();
    }
}