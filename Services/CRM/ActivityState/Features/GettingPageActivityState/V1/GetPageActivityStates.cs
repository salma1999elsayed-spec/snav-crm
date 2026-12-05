using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.ActivityState.Features.GettingPageActivityStates.V1
{
    using CRM.ActivityState.Features;
    using CRM.Models;
    public record GetPageActivityStates(List<string>? Ids, string search = "") : IQuery<GetPageActivityStatesResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageActivityStatesResult(List<ActivityStateResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageActivityStatesValidator : AbstractValidator<GetPageActivityStates>
    {
        public GetPageActivityStatesValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageActivityStatesHandler : IQueryHandler<GetPageActivityStates, GetPageActivityStatesResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageActivityStatesHandler> _logger;
        private readonly ISettings _settings;

        public GetPageActivityStatesHandler(ApplicationDbContext context, ILogger<GetPageActivityStatesHandler> logger, IMapper mapper,ISettings settings)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
        }

        public async Task<GetPageActivityStatesResult> Handle(GetPageActivityStates request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageActivityStates), request);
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
            var query = (_context.Set<ActivityState>()
                 .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.search) || x.Description == request.search))
                 .ApplyCrmFilters<ActivityState, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                 .ApplyOrders<ActivityState, Guid>(request.grpcReq?.Orders ?? new(), _logger));

            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<ActivityStateResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageActivityStatesResult(entries, pageInfo);
        }
    }
}
