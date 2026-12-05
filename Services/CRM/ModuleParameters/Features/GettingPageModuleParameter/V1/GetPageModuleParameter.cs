using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.ModuleParameters.Models;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;

namespace CRM.ModuleParameters.Features.GettingPageModuleParameter.V1
{
    public record GetPageModuleParameter(List<string>? Ids, string Search = "") : IQuery<GetPageModuleParameterResult>
    {
        public CommonGetPageReqDto? GrpcReq { get; set; }
    }
    public record GetPageModuleParameterResult(List<ModuleParameterResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageModuleParameterValidator : AbstractValidator<GetPageModuleParameter>
    {
        public GetPageModuleParameterValidator()
        {
        }
    }
    public class GetPageModuleParameterHandler : IQueryHandler<GetPageModuleParameter, GetPageModuleParameterResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageModuleParameterHandler> _logger;
        private readonly ISettings _settings;

        public GetPageModuleParameterHandler(ApplicationDbContext context, ILogger<GetPageModuleParameterHandler> logger, IMapper mapper,ISettings settings)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
        }

        public async Task<GetPageModuleParameterResult> Handle(GetPageModuleParameter request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageModuleParameter), request);

            int grpcReqPageSize = (int)(request.GrpcReq?.PageSize ?? 0);
            int grpcReqPageIndex = (int)(request.GrpcReq?.PageIndex ?? 0);
            int minPageSize = _settings.MinPageSize;
            int maxPageSize = _settings.MaxPageSize;
            int defaultPageSize = _settings.DefaultPageSize;

            // Clamped, not discarded. This used to read "> min && < max ? requested : default", so a
            // caller asking for more than MaxPageSize silently got DefaultPageSize — ten rows for a
            // request for a thousand, with pageInfo still reporting the true total. Too small still
            // falls back to the default; too large now gives as much as the server will serve.
            int pageSize = grpcReqPageSize <= minPageSize ? defaultPageSize : Math.Min(grpcReqPageSize, maxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;
            var query = (_context.Set<ModuleParameter>()
                    .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.Search)
                        || x!.Name!.Contains(request.Search)
                        || x!.Value!.Contains(request.Search)
                        || x!.Description!.Contains(request.Search)
                        ))
                    .ApplyCrmFilters<ModuleParameter, Guid>(request.GrpcReq?.Filters ?? new(), _logger)
                    .ApplyOrders<ModuleParameter, Guid>(request.GrpcReq?.Orders ?? new(), _logger));

            var count = await query.CountAsync();

            var entries = (await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<ModuleParameterResult>(f)).ToList();

            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };

            return new GetPageModuleParameterResult(entries, pageInfo);
        }
    }
}
