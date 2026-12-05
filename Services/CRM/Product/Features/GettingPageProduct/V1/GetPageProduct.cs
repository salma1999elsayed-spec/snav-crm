using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.Product.Features.GettingPageProduct.V1
{
    using BuildingBlocks.Web;

    public record GetPageProduct(string search = "") : IQuery<GetPageProductResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }

    public record GetPageProductResult(List<ProductResult> Items, CommonPageInfoResDto PageInfo);

    public class GetPageProductHandler : IQueryHandler<GetPageProduct, GetPageProductResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly IMapper _mapper;
        private readonly ILogger<GetPageProductHandler> _logger;
        private readonly ISettings _settings;

        public GetPageProductHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetPageProductHandler> logger, ISettings settings)
        {
            _context = context;
            _mapper = mapper;
            _logger = logger;
            _settings = settings;
        }

        public async Task<GetPageProductResult> Handle(GetPageProduct request, CancellationToken cancellationToken)
        {
            int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? 0);
            int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? 0);
            int pageSize = grpcReqPageSize <= _settings.MinPageSize ? _settings.DefaultPageSize : Math.Min(grpcReqPageSize, _settings.MaxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

            var searched = _context.Set<CRM.Models.Product>()
                .Where(x => string.IsNullOrEmpty(request.search) ||
                            x.Name.Contains(request.search) ||
                            (x.Code != null && x.Code.Contains(request.search)) ||
                            (x.Sku != null && x.Sku.Contains(request.search)) ||
                            (x.ProductFamily != null && x.ProductFamily.Contains(request.search)));
            // Priced / CatalogId / CategoryId are no column of Product: applied here, the rest as usual.
            var (filtered, rest) = await CRM.Product.ProductListFilters.ApplyAsync(_context, searched, request.grpcReq?.Filters, cancellationToken);
            var query = filtered
                .ApplyCrmFilters<CRM.Models.Product, Guid>(rest, _logger)
                .ApplyOrdersOrNewest<CRM.Models.Product, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync(cancellationToken);
            // The page's ids are sorted, then its rows read by id. Sorting the whole rows (with their two nvarchar(max)
            // columns) ran past the 30 s command timeout on the test server for 21,516 products, while the count and an
            // unsorted read of every product finished in seconds.
            var ids = await query.OrderForPaging().Skip((pageIndex - 1) * pageSize).Take(pageSize).Select(x => x.Id).ToListAsync(cancellationToken);
            var rows = await _context.Set<CRM.Models.Product>().AsNoTracking().Where(x => ids.Contains(x.Id)).ToListAsync(cancellationToken);
            var byId = rows.ToDictionary(x => x.Id);
            var entries = ids.Where(byId.ContainsKey).Select(id => byId[id]).ToList();

            CommonPageInfoResDto pageInfo = new()
            {
                PageSize = pageSize, PageIndex = pageIndex, TotalItems = count,
                TotalPages = (int)Math.Ceiling((decimal)count / pageSize)
            };
            return new GetPageProductResult(_mapper.Map<List<ProductResult>>(entries), pageInfo);
        }
    }
}
