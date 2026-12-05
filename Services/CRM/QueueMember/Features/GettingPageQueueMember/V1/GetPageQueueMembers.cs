using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.QueueMember.Features.GettingPageQueueMember.V1;

/// <summary>One page of queue members: of one queue, or of several at once (an IN filter on QueueId).</summary>
public record GetPageQueueMembers(CommonGetPageReqDto Request) : IQuery<GetPageQueueMembersResult>;
public record GetPageQueueMembersResult(System.Collections.Generic.List<QueueMemberResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageQueueMembersHandler : IQueryHandler<GetPageQueueMembers, GetPageQueueMembersResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageQueueMembersHandler> _logger;

    public GetPageQueueMembersHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageQueueMembersHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageQueueMembersResult> Handle(GetPageQueueMembers request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.QueueMember>().AsNoTracking()
            .Where(x => search == null || false)
            .ApplyCrmFilters<CRM.Models.QueueMember, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.QueueMember, Guid>(req.Orders, _logger) : query.OrderBy(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageQueueMembersResult(rows.Select(x => _mapper.Map<QueueMemberResult>(x)).ToList(), pageInfo);
    }
}
