using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.OpportunityContactRole.Features.GettingPageOpportunityContactRole.V1;

/// <summary>One page of the contact roles of an opportunity.</summary>
public record GetPageOpportunityContactRoles(CommonGetPageReqDto Request) : IQuery<GetPageOpportunityContactRolesResult>;
public record GetPageOpportunityContactRolesResult(System.Collections.Generic.List<OpportunityContactRoleResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageOpportunityContactRolesHandler : IQueryHandler<GetPageOpportunityContactRoles, GetPageOpportunityContactRolesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageOpportunityContactRolesHandler> _logger;

    public GetPageOpportunityContactRolesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageOpportunityContactRolesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageOpportunityContactRolesResult> Handle(GetPageOpportunityContactRoles request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.OpportunityContactRole>().AsNoTracking()
            .Include(x => x.Contact)
            .Where(x => search == null || false)
            .ApplyCrmFilters<CRM.Models.OpportunityContactRole, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.OpportunityContactRole, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageOpportunityContactRolesResult(rows.Select(x => _mapper.Map<OpportunityContactRoleResult>(x)).ToList(), pageInfo);
    }
}
