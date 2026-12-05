using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.Catalog.Features.GettingPageCatalog.V1
{
    using BuildingBlocks.Web;

    public record GetPageCatalog(string search = "") : IQuery<GetPageCatalogResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }

    public record GetPageCatalogResult(List<CatalogResult> Items, CommonPageInfoResDto PageInfo);

    public class GetPageCatalogHandler : IQueryHandler<GetPageCatalog, GetPageCatalogResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageCatalogHandler> _logger;
        private readonly ISettings _settings;

        public GetPageCatalogHandler(ApplicationDbContext context, ILogger<GetPageCatalogHandler> logger, ISettings settings)
        {
            _context = context;
            _logger = logger;
            _settings = settings;
        }

        public async Task<GetPageCatalogResult> Handle(GetPageCatalog request, CancellationToken cancellationToken)
        {
            int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? 0);
            int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? 0);
            int pageSize = grpcReqPageSize <= _settings.MinPageSize ? _settings.DefaultPageSize : Math.Min(grpcReqPageSize, _settings.MaxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

            var query = _context.Set<CRM.Models.Catalog>()
                .Where(x => string.IsNullOrEmpty(request.search) ||
                            x.Name.Contains(request.search) ||
                            (x.Description != null && x.Description.Contains(request.search)))
                .ApplyCrmFilters<CRM.Models.Catalog, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                .ApplyOrders<CRM.Models.Catalog, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync(cancellationToken);
            var entries = await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .Select(x => new CatalogResult(x.Id, x.Name, x.Description, x.IsActive, x.Categories.Count, x.SortOrder, x.EffectiveStartDate, x.EffectiveEndDate))
                .ToListAsync(cancellationToken);

            CommonPageInfoResDto pageInfo = new()
            {
                PageSize = pageSize, PageIndex = pageIndex, TotalItems = count,
                TotalPages = (int)Math.Ceiling((decimal)count / pageSize)
            };
            return new GetPageCatalogResult(entries, pageInfo);
        }
    }
}
