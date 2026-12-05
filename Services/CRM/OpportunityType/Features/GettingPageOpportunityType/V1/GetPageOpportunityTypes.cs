using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.OpportunityType.Features.GettingPageOpportunityTypes.V1
{
    using CRM.OpportunityType.Features;
    using CRM.Models;
    public record GetPageOpportunityTypes(List<string>? Ids, string search = "") : IQuery<GetPageOpportunityTypesResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageOpportunityTypesResult(List<OpportunityTypeResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageOpportunityTypesValidator : AbstractValidator<GetPageOpportunityTypes>
    {
        public GetPageOpportunityTypesValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageOpportunityTypesHandler : IQueryHandler<GetPageOpportunityTypes, GetPageOpportunityTypesResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageOpportunityTypesHandler> _logger;
        private readonly ISettings _settings;

        public GetPageOpportunityTypesHandler(ApplicationDbContext context, ILogger<GetPageOpportunityTypesHandler> logger, IMapper mapper,ISettings settings)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
        }

        public async Task<GetPageOpportunityTypesResult> Handle(GetPageOpportunityTypes request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageOpportunityTypes), request);
            //Guard.Against.Null(request, nameof(request));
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
            var query = (_context.Set<OpportunityType>()
                 .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.search) || x.Description == request.search))
                 .ApplyCrmFilters<OpportunityType, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                 .ApplyOrders<OpportunityType, Guid>(request.grpcReq?.Orders ?? new(), _logger));

            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<OpportunityTypeResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageOpportunityTypesResult(entries, pageInfo);
        }
    }
}
