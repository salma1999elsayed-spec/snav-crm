using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.RecordHistory.Features.GettingPageRecordHistory.V1;

/// <summary>One page of the field history of a record (EntityName and RecordId filters), newest first.</summary>
public record GetPageRecordHistories(CommonGetPageReqDto Request) : IQuery<GetPageRecordHistoriesResult>;
public record GetPageRecordHistoriesResult(System.Collections.Generic.List<RecordHistoryResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageRecordHistoriesHandler : IQueryHandler<GetPageRecordHistories, GetPageRecordHistoriesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageRecordHistoriesHandler> _logger;

    public GetPageRecordHistoriesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageRecordHistoriesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageRecordHistoriesResult> Handle(GetPageRecordHistories request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        // Without the record whose rows to list, every row in the tenant would come back.
        if (!req.Filters.ContainsKey("RecordId"))
            return new GetPageRecordHistoriesResult(new(), ListPaging.PageInfo(1, ListPaging.Resolve(_settings, req).PageSize, 0));
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.RecordHistory>().AsNoTracking()
            .Where(x => search == null || x.Field.Contains(search))
            .ApplyCrmFilters<CRM.Models.RecordHistory, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.RecordHistory, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query
            .Select(h => new RecordHistoryResult(h.Id, h.EntityName, h.RecordId, h.Field, h.OldValue, h.NewValue, h.CreatedBy, h.CreatedAt))
            .ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageRecordHistoriesResult(rows, pageInfo);
    }
}
