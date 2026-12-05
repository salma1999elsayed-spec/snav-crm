using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using BuildingBlocks.Web;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.DiscountApproval.Features.GettingPageDiscountApproval.V1;

/// <summary>One page of discount approvals (of an opportunity), newest first, each pending one marked with whether the signed-in user can decide it.</summary>
public record GetPageDiscountApprovals(CommonGetPageReqDto Request) : IQuery<GetPageDiscountApprovalsResult>;
public record GetPageDiscountApprovalsResult(System.Collections.Generic.List<DiscountApprovalResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageDiscountApprovalsHandler : IQueryHandler<GetPageDiscountApprovals, GetPageDiscountApprovalsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageDiscountApprovalsHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public GetPageDiscountApprovalsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageDiscountApprovalsHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<GetPageDiscountApprovalsResult> Handle(GetPageDiscountApprovals request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.DiscountApproval>().AsNoTracking()
            .Where(x => search == null || x.Status.Contains(search) || (x.Comments != null && x.Comments.Contains(search)))
            .ApplyCrmFilters<CRM.Models.DiscountApproval, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.DiscountApproval, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);

        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        var results = rows.Select(DiscountApprovalResult.From).ToList();

        // Same rule as GetAllDiscountApproval: whether this user may approve each pending request, asked once per requester.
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
        return new GetPageDiscountApprovalsResult(results, pageInfo);
    }
}
