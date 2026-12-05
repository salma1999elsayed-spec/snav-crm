using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Opportunity.Features.GettingPageOpportunitys.V1
{
    using CRM.Opportunity.Features;
    using CRM.Models;
    using BuildingBlocks.Web;

    public record GetPageOpportunitys(List<string>? Ids, string search = "") : IQuery<GetPageOpportunitysResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageOpportunitysResult(List<OpportunityResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageOpportunitysValidator : AbstractValidator<GetPageOpportunitys>
    {
        public GetPageOpportunitysValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageOpportunitysHandler : IQueryHandler<GetPageOpportunitys, GetPageOpportunitysResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageOpportunitysHandler> _logger;
        private readonly ISettings _settings;

        private readonly IRecordVisibility _visibility;

        public GetPageOpportunitysHandler(ApplicationDbContext context, ILogger<GetPageOpportunitysHandler> logger, IMapper mapper, ISettings settings, IRecordVisibility visibility)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _visibility = visibility;
        }

        public async Task<GetPageOpportunitysResult> Handle(GetPageOpportunitys request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageOpportunitys), request);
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

            // The user's own opportunities, their reports' and their department's (all for an admin).
            var visible = await _visibility.GetAsync(cancellationToken);
            var query = _context.Set<Opportunity>()
                         .VisibleTo(visible, o => o.OwnerId)
                         .Where(x =>
                             (request.Ids != null && request.Ids.Contains(x.Id.ToString())) ||
                             (string.IsNullOrEmpty(request.search) || (
                                 (x.Description != null && x.Description.Contains(request.search)) ||
                                 (x.ArabicDescription != null && x.ArabicDescription.Contains(request.search)) ||
                                 (x.Code != null && x.Code.Contains(request.search)) ||
                                 (x.Note != null && x.Note.Contains(request.search))
                             ))
                         )
                         .ApplyCrmFilters<Opportunity, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                         .ApplyOrdersOrNewest<Opportunity, Guid>(request.grpcReq?.Orders ?? new(), _logger);


            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<OpportunityResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageOpportunitysResult(entries, pageInfo);
        }
    }
}
