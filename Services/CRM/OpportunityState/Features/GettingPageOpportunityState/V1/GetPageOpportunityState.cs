using CRM.Shared;


    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.OpportunityState.Features.GettingPageOpportunityState.V1
    {
        public record GetPageOpportunityState(List<string>? Ids, string search = "") : IQuery<GetPageOpportunityStateResult>
        {
            public CommonGetPageReqDto? grpcReq { get; set; }
        }

        public record GetPageOpportunityStateResult(List<OpportunityStateResult> Items, CommonPageInfoResDto PageInfo);
        public class GetPageOpportunityStateValidator : AbstractValidator<GetPageOpportunityState>
        {
            public GetPageOpportunityStateValidator()
            {

            }
        }

        public class GetPageOpportunityStateHandler : IQueryHandler<GetPageOpportunityState, GetPageOpportunityStateResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetPageOpportunityStateHandler> _logger;
            private readonly ISettings _settings;

            public GetPageOpportunityStateHandler(ApplicationDbContext context, ILogger<GetPageOpportunityStateHandler> logger, IMapper mapper, ISettings settings)
            {
                _context = context;
                _logger = logger;
                _mapper = mapper;
                _settings = settings;
            }

            public async Task<GetPageOpportunityStateResult> Handle(GetPageOpportunityState request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageOpportunityState), request);
                int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? 0);
                int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? 0);
                int minPageSize = _settings.MinPageSize;
                int maxPageSize = _settings.MaxPageSize;
                int defaultPageSize = _settings.DefaultPageSize;

                // Clamped, not discarded. This used to read "> min && < max ? requested : default", so a
            // caller asking for more than MaxPageSize silently got DefaultPageSize — ten rows for a
            // request for a thousand, with pageInfo still reporting the true total. Too small still
            // falls back to the default; too large now gives as much as the server will serve.
            int pageSize = grpcReqPageSize <= minPageSize ? defaultPageSize : Math.Min(grpcReqPageSize, maxPageSize);
                int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;
                var query = (_context.Set<Models.OpportunityState>()
                    .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.search) || x.Name.Contains(request.search)))
                    .ApplyCrmFilters<Models.OpportunityState, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                    .ApplyOrders<Models.OpportunityState, Guid>(request.grpcReq?.Orders ?? new(), _logger));

                var count = await query.CountAsync();

                var entries = (await query
                    .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                    .Take(pageSize)
                    .ToListAsync())
                    .Select(f => _mapper.Map<OpportunityStateResult>(f)).ToList();
            
                var pages = ((decimal)count / (decimal)pageSize);
                CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
                return new GetPageOpportunityStateResult(entries, pageInfo);
            }

        }

    }


    