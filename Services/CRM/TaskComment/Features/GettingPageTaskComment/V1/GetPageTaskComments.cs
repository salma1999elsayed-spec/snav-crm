using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.TaskComment.Features.GettingPageTaskComment.V1;

/// <summary>One page of the comments of a task, oldest first like a conversation.</summary>
public record GetPageTaskComments(CommonGetPageReqDto Request) : IQuery<GetPageTaskCommentsResult>;
public record GetPageTaskCommentsResult(System.Collections.Generic.List<TaskCommentResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageTaskCommentsHandler : IQueryHandler<GetPageTaskComments, GetPageTaskCommentsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageTaskCommentsHandler> _logger;

    public GetPageTaskCommentsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageTaskCommentsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageTaskCommentsResult> Handle(GetPageTaskComments request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        // Without the record whose rows to list, every row in the tenant would come back.
        if (!req.Filters.ContainsKey("TaskId"))
            return new GetPageTaskCommentsResult(new(), ListPaging.PageInfo(1, ListPaging.Resolve(_settings, req).PageSize, 0));
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.TaskComment>().AsNoTracking()
            .Where(x => search == null || x.Comment.Contains(search))
            .ApplyCrmFilters<CRM.Models.TaskComment, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.TaskComment, Guid>(req.Orders, _logger) : query.OrderBy(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageTaskCommentsResult(rows.Select(x => TaskCommentResult.From(x)).ToList(), pageInfo);
    }
}
