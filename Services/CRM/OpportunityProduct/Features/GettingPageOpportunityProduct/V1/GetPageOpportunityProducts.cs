using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.OpportunityProduct.Features.GettingPageOpportunityProduct.V1;

/// <summary>One page of the products of an opportunity.</summary>
public record GetPageOpportunityProducts(CommonGetPageReqDto Request) : IQuery<GetPageOpportunityProductsResult>;
public record GetPageOpportunityProductsResult(System.Collections.Generic.List<OpportunityProductResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageOpportunityProductsHandler : IQueryHandler<GetPageOpportunityProducts, GetPageOpportunityProductsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageOpportunityProductsHandler> _logger;

    public GetPageOpportunityProductsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageOpportunityProductsHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageOpportunityProductsResult> Handle(GetPageOpportunityProducts request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.OpportunityProduct>().AsNoTracking()
            .Where(x => search == null || false)
            .ApplyCrmFilters<CRM.Models.OpportunityProduct, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.OpportunityProduct, Guid>(req.Orders, _logger) : query.OrderBy(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageOpportunityProductsResult(rows.Select(x => _mapper.Map<OpportunityProductResult>(x)).ToList(), pageInfo);
    }
}
