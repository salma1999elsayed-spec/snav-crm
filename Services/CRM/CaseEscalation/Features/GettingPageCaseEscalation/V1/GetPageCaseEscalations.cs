using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.CaseEscalation.Features.GettingPageCaseEscalation.V1;

/// <summary>One page of the escalations of a case, latest first.</summary>
public record GetPageCaseEscalations(CommonGetPageReqDto Request) : IQuery<GetPageCaseEscalationsResult>;
public record GetPageCaseEscalationsResult(System.Collections.Generic.List<CaseEscalationResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageCaseEscalationsHandler : IQueryHandler<GetPageCaseEscalations, GetPageCaseEscalationsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageCaseEscalationsHandler> _logger;

    public GetPageCaseEscalationsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageCaseEscalationsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageCaseEscalationsResult> Handle(GetPageCaseEscalations request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.CaseEscalation>().AsNoTracking()
            .Where(x => search == null || x.Reason != null && x.Reason.Contains(search))
            .ApplyCrmFilters<CRM.Models.CaseEscalation, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.CaseEscalation, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.EscalatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageCaseEscalationsResult(rows.Select(x => _mapper.Map<CaseEscalationResult>(x)).ToList(), pageInfo);
    }
}
