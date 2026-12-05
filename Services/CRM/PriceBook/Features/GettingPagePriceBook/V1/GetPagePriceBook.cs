using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.PriceBook.Features.GettingPagePriceBook.V1
{
    using BuildingBlocks.Web;

    public record GetPagePriceBook(string search = "") : IQuery<GetPagePriceBookResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }

    public record GetPagePriceBookResult(List<PriceBookResult> Items, CommonPageInfoResDto PageInfo);

    public class GetPagePriceBookHandler : IQueryHandler<GetPagePriceBook, GetPagePriceBookResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly IMapper _mapper;
        private readonly ILogger<GetPagePriceBookHandler> _logger;
        private readonly ISettings _settings;

        public GetPagePriceBookHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetPagePriceBookHandler> logger, ISettings settings)
        {
            _context = context;
            _mapper = mapper;
            _logger = logger;
            _settings = settings;
        }

        public async Task<GetPagePriceBookResult> Handle(GetPagePriceBook request, CancellationToken cancellationToken)
        {
            int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? 0);
            int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? 0);
            int pageSize = grpcReqPageSize <= _settings.MinPageSize ? _settings.DefaultPageSize : Math.Min(grpcReqPageSize, _settings.MaxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

            var query = _context.Set<CRM.Models.PriceBook>()
                .Where(x => string.IsNullOrEmpty(request.search) ||
                            x.Name.Contains(request.search) ||
                            (x.Code != null && x.Code.Contains(request.search)) ||
                            (x.Description != null && x.Description.Contains(request.search)))
                .ApplyCrmFilters<CRM.Models.PriceBook, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                .ApplyOrdersOrNewest<CRM.Models.PriceBook, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync(cancellationToken);
            var entries = await query.OrderForPaging().Skip((pageIndex - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);

            CommonPageInfoResDto pageInfo = new()
            {
                PageSize = pageSize, PageIndex = pageIndex, TotalItems = count,
                TotalPages = (int)Math.Ceiling((decimal)count / pageSize)
            };
            return new GetPagePriceBookResult(_mapper.Map<List<PriceBookResult>>(entries), pageInfo);
        }
    }
}
