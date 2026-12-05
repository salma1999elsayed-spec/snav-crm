using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Campaign.Features.GettingPageCampaign.V1
{
    using BuildingBlocks.Web;
    using CRM.Models;

    public record GetPageCampaign(List<string>? Ids, string search = "") : IQuery<GetPageCampaignResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }

    public record GetPageCampaignResult(List<CampaignResult> Items, CommonPageInfoResDto PageInfo);

    public class GetPageCampaignValidator : AbstractValidator<GetPageCampaign>
    {
        public GetPageCampaignValidator()
        {
        }
    }

    public class GetPageCampaignHandler : IQueryHandler<GetPageCampaign, GetPageCampaignResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageCampaignHandler> _logger;
        private readonly ISettings _settings;

        public GetPageCampaignHandler(ApplicationDbContext context, ILogger<GetPageCampaignHandler> logger, IMapper mapper, ISettings settings)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
        }

        public async Task<GetPageCampaignResult> Handle(GetPageCampaign request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageCampaign), request);

            int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? 0);
            int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? 0);
            int minPageSize = _settings.MinPageSize;
            int maxPageSize = _settings.MaxPageSize;
            int defaultPageSize = _settings.DefaultPageSize;

            // Same clamping as the other lists: too small falls back to the default, too large is
            // capped at MaxPageSize rather than silently collapsing to the default.
            int pageSize = grpcReqPageSize <= minPageSize ? defaultPageSize : Math.Min(grpcReqPageSize, maxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

            // Campaigns are shared across the tenant, so this is not narrowed to the current user
            // the way Contacts are — it matches GetAllCampaign, which also returns the whole set.
            var query = _context.Set<CRM.Models.Campaign>()
                          .Where(x =>
                              (request.Ids != null && request.Ids.Contains(x.Id.ToString())) ||
                              (string.IsNullOrEmpty(request.search) || (
                                  (x.Name != null && x.Name.Contains(request.search)) ||
                                  (x.Status != null && x.Status.Contains(request.search)) ||
                                  (x.CampaignType != null && x.CampaignType.Contains(request.search)) ||
                                  (x.Description != null && x.Description.Contains(request.search))
                              ))
                          )
                          .ApplyCrmFilters<CRM.Models.Campaign, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                          .ApplyOrdersOrNewest<CRM.Models.Campaign, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync();

            var entries = (await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<CampaignResult>(f)).ToList();

            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageCampaignResult(entries, pageInfo);
        }
    }
}
