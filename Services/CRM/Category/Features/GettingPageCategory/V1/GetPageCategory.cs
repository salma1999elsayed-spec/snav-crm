using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.Category.Features.GettingPageCategory.V1
{
    using BuildingBlocks.Web;

    public record GetPageCategory(Guid? CatalogId, string search = "") : IQuery<GetPageCategoryResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }

    public record GetPageCategoryResult(List<CategoryResult> Items, CommonPageInfoResDto PageInfo);

    public class GetPageCategoryHandler : IQueryHandler<GetPageCategory, GetPageCategoryResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageCategoryHandler> _logger;
        private readonly ISettings _settings;

        public GetPageCategoryHandler(ApplicationDbContext context, ILogger<GetPageCategoryHandler> logger, ISettings settings)
        {
            _context = context;
            _logger = logger;
            _settings = settings;
        }

        public async Task<GetPageCategoryResult> Handle(GetPageCategory request, CancellationToken cancellationToken)
        {
            int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? 0);
            int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? 0);
            int pageSize = grpcReqPageSize <= _settings.MinPageSize ? _settings.DefaultPageSize : Math.Min(grpcReqPageSize, _settings.MaxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

            // The gRPC server reads the CatalogId filter and passes it here, so GetAll and GetPage
            // narrow by catalog the same way.
            var query = _context.Set<CRM.Models.Category>()
                .Where(x => request.CatalogId == null || x.CatalogId == request.CatalogId)
                .Where(x => string.IsNullOrEmpty(request.search) ||
                            x.Name.Contains(request.search) ||
                            (x.Description != null && x.Description.Contains(request.search)))
                .ApplyOrders<CRM.Models.Category, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync(cancellationToken);
            var entries = await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .Select(CategoryResult.Projection)
                .ToListAsync(cancellationToken);

            CommonPageInfoResDto pageInfo = new()
            {
                PageSize = pageSize, PageIndex = pageIndex, TotalItems = count,
                TotalPages = (int)Math.Ceiling((decimal)count / pageSize)
            };
            return new GetPageCategoryResult(entries, pageInfo);
        }
    }
}
