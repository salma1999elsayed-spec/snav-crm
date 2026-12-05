using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Case.Features.GettingPageCase.V1;

/// <summary>One page of cases, searched by subject, status, account or contact, filtered and sorted on the server.</summary>
public record GetPageCases(CommonGetPageReqDto Request) : IQuery<GetPageCasesResult>;
public record GetPageCasesResult(System.Collections.Generic.List<CaseResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageCasesHandler : IQueryHandler<GetPageCases, GetPageCasesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageCasesHandler> _logger;

    public GetPageCasesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageCasesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageCasesResult> Handle(GetPageCases request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.Case>().AsNoTracking()
            .Include(x => x.Account)
            .Include(x => x.Contact)
            .Where(x => search == null || x.Subject.Contains(search) || (x.Description != null && x.Description.Contains(search)) || x.Status.Contains(search) || (x.Account != null && ((x.Account.Name != null && x.Account.Name.Contains(search)) || (x.Account.Description != null && x.Account.Description.Contains(search)))) || (x.Contact != null && x.Contact.FullName != null && x.Contact.FullName.Contains(search)))
            .ApplyCrmFilters<CRM.Models.Case, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.Case, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageCasesResult(rows.Select(x => _mapper.Map<CaseResult>(x)).ToList(), pageInfo);
    }
}
