// CRM/DiscountApproval/Features/GettingAllDiscountApproval/V1/GetAllDiscountApproval.cs
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Web;
using CRM.Data;
namespace CRM.DiscountApproval.Features.GettingAllDiscountApproval.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllDiscountApproval(Guid? OpportunityId, string? Status) : IQuery<System.Collections.Generic.List<DiscountApprovalResult>>;

public class GetAllDiscountApprovalHandler : IQueryHandler<GetAllDiscountApproval, System.Collections.Generic.List<DiscountApprovalResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllDiscountApprovalHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public GetAllDiscountApprovalHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllDiscountApprovalHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<DiscountApprovalResult>> Handle(GetAllDiscountApproval request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.DiscountApproval>().AsQueryable();
        if (request.OpportunityId.HasValue) query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);
        if (!string.IsNullOrWhiteSpace(request.Status)) query = query.Where(x => x.Status == request.Status);

        var entries = await query.ToListAsync(cancellationToken);
        var results = entries.Select(DiscountApprovalResult.From).ToList();

        // Tell the caller which pending requests they may decide, one check per requester.
        var userId = _userProvider.GetCurrentUserId();
        var byRequester = new Dictionary<string, bool>();
        for (var i = 0; i < results.Count; i++)
        {
            if (results[i].Status != "Pending") continue;
            var key = results[i].RequestedBy ?? string.Empty;
            if (!byRequester.TryGetValue(key, out var canDecide))
            {
                canDecide = await DiscountApprovalPolicy.CanDecideAsync(_context, userId, results[i].RequestedBy, cancellationToken);
                byRequester[key] = canDecide;
            }
            results[i] = results[i] with { CanDecide = canDecide };
        }
        return results;
    }
}
