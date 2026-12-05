using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Google.Protobuf.Collections;
using Microsoft.EntityFrameworkCore;

namespace CRM.Contract.Features.GettingPageContract.V1;

/// <summary>
/// One page of contracts, searched by number, description or account, filtered and sorted on the server. As the
/// contract list reads them: Status "Expired" and "Activated" are worked out from the end date (an activated
/// contract past its end is expired), and From/To keep the contracts whose term overlaps those dates.
/// </summary>
public record GetPageContracts(CommonGetPageReqDto Request) : IQuery<GetPageContractsResult>;
public record GetPageContractsResult(System.Collections.Generic.List<ContractResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageContractsHandler : IQueryHandler<GetPageContracts, GetPageContractsResult>
{
    // Filter keys that are not columns, applied here rather than by ApplyCrmFilters.
    public const string StatusFilter = "Status";
    public const string FromFilter = "From";
    public const string ToFilter = "To";

    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageContractsHandler> _logger;

    public GetPageContractsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageContractsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageContractsResult> Handle(GetPageContracts request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var rest = new MapField<string, CommonPropFilterItemDto>();
        string? status = null;
        DateTime? from = null, to = null;
        foreach (var (key, filter) in req.Filters)
        {
            if (string.Equals(key, StatusFilter, StringComparison.OrdinalIgnoreCase)) status = filter?.Value;
            else if (string.Equals(key, FromFilter, StringComparison.OrdinalIgnoreCase)) from = ParseDate(filter?.Value);
            else if (string.Equals(key, ToFilter, StringComparison.OrdinalIgnoreCase)) to = ParseDate(filter?.Value);
            else rest.Add(key, filter);
        }

        var query = _context.Set<CRM.Models.Contract>().AsNoTracking()
            .Where(x => search == null || x.ContractNumber.Contains(search)
                        || (x.Description != null && x.Description.Contains(search))
                        || (x.Account != null && ((x.Account.Name != null && x.Account.Name.Contains(search)) || (x.Account.Description != null && x.Account.Description.Contains(search)))))
            .ApplyCrmFilters<CRM.Models.Contract, Guid>(rest, _logger);

        var today = DateTime.UtcNow.Date;
        if (status == ContractStatuses.Expired)
            query = query.Where(x => x.Status == ContractStatuses.Activated && x.EndDate < today);
        else if (status == ContractStatuses.Activated)
            query = query.Where(x => x.Status == ContractStatuses.Activated && (x.EndDate == null || x.EndDate >= today));
        else if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(x => x.Status == status);
        if (from.HasValue || to.HasValue)
        {
            var start = (from ?? to)!.Value.Date;
            var end = (to ?? from)!.Value.Date;
            query = query.Where(x => (x.StartDate == null || x.StartDate <= end) && (x.EndDate == null || x.EndDate >= start));
        }
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.Contract, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);

        var (rows, pageInfo) = await query
            .Select(x => new { Contract = x, AccountName = x.Account != null ? (x.Account.Name ?? x.Account.Description) : null })
            .ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageContractsResult(rows.Select(e => _mapper.Map<ContractResult>(e.Contract) with { AccountName = e.AccountName }).ToList(), pageInfo);
    }

    private static DateTime? ParseDate(string? value)
        => DateTime.TryParse(value, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AdjustToUniversal, out var d) ? d : null;
}
