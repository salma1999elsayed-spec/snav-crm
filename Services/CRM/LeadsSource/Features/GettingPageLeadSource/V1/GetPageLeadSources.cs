using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.LeadsSource.Features.GettingPageLeadSource.V1
{
    using CRM.Models;

    /// <summary>One page of lead sources, searched by code or name. (The service's GetPage used to page the leads.)</summary>
    public record GetPageLeadSources(CommonGetPageReqDto Request) : IQuery<GetPageLeadSourcesResult>;
    public record GetPageLeadSourcesResult(List<LeadSourceResult> Items, CommonPageInfoResDto PageInfo);

    public class GetPageLeadSourcesHandler : IQueryHandler<GetPageLeadSources, GetPageLeadSourcesResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageLeadSourcesHandler> _logger;
        private readonly ISettings _settings;

        public GetPageLeadSourcesHandler(ApplicationDbContext context, ILogger<GetPageLeadSourcesHandler> logger, IMapper mapper, ISettings settings)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
        }

        public async Task<GetPageLeadSourcesResult> Handle(GetPageLeadSources request, CancellationToken cancellationToken)
        {
            var search = PagedQuery.Search(request.Request);
            var query = _context.Set<LeadSource>().AsNoTracking()
                .Where(x => search == null
                            || (x.Code != null && x.Code.Contains(search))
                            || (x.Description != null && x.Description.Contains(search))
                            || (x.ArabicDescription != null && x.ArabicDescription.Contains(search)))
                .ApplyCrmFilters<LeadSource, Guid>(request.Request.Filters, _logger);
            // A lookup keeps its own order (by name), not newest first.
            query = request.Request.Orders.Count > 0
                ? query.ApplyOrders<LeadSource, Guid>(request.Request.Orders, _logger)
                : query.OrderBy(x => x.Description);

            var (rows, pageInfo) = await query.ReadPageAsync(_settings, request.Request, cancellationToken);
            return new GetPageLeadSourcesResult(rows.Select(r => _mapper.Map<LeadSourceResult>(r)).ToList(), pageInfo);
        }
    }
}
