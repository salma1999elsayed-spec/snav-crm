using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.ProductCategory.Features.GettingPageProductCategory.V1;

/// <summary>One page of product-category links (of a product or a category), searched by product or category name.</summary>
public record GetPageProductCategories(CommonGetPageReqDto Request) : IQuery<GetPageProductCategoriesResult>;
public record GetPageProductCategoriesResult(System.Collections.Generic.List<ProductCategoryResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageProductCategoriesHandler : IQueryHandler<GetPageProductCategories, GetPageProductCategoriesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageProductCategoriesHandler> _logger;

    public GetPageProductCategoriesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageProductCategoriesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageProductCategoriesResult> Handle(GetPageProductCategories request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.ProductCategory>().AsNoTracking()
            .Where(x => search == null || (x.Product != null && x.Product.Name.Contains(search)) || (x.Category != null && x.Category.Name.Contains(search)))
            .ApplyCrmFilters<CRM.Models.ProductCategory, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.ProductCategory, Guid>(req.Orders, _logger) : query.OrderBy(x => x.CreatedAt);
        var (rows, pageInfo) = await query
            .Select(x => new ProductCategoryResult(
                x.Id, x.ProductId, x.Product != null ? x.Product.Name : null,
                x.CategoryId, x.Category != null ? x.Category.Name : null,
                x.Category != null ? (Guid?)x.Category.CatalogId : null,
                x.Category != null && x.Category.Catalog != null ? x.Category.Catalog.Name : null))
            .ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageProductCategoriesResult(rows, pageInfo);
    }
}
