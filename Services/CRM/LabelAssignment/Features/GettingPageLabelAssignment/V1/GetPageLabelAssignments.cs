using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.LabelAssignment.Features.GettingPageLabelAssignment.V1;

/// <summary>One page of label assignments, e.g. those of the records a list page shows (an IN filter on their ids).</summary>
public record GetPageLabelAssignments(CommonGetPageReqDto Request) : IQuery<GetPageLabelAssignmentsResult>;
public record GetPageLabelAssignmentsResult(System.Collections.Generic.List<LabelAssignmentResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageLabelAssignmentsHandler : IQueryHandler<GetPageLabelAssignments, GetPageLabelAssignmentsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageLabelAssignmentsHandler> _logger;

    public GetPageLabelAssignmentsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageLabelAssignmentsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageLabelAssignmentsResult> Handle(GetPageLabelAssignments request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.LabelAssignment>().AsNoTracking()
            .Where(x => search == null || false)
            .ApplyCrmFilters<CRM.Models.LabelAssignment, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.LabelAssignment, Guid>(req.Orders, _logger) : query.OrderBy(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageLabelAssignmentsResult(rows.Select(x => _mapper.Map<LabelAssignmentResult>(x)).ToList(), pageInfo);
    }
}
