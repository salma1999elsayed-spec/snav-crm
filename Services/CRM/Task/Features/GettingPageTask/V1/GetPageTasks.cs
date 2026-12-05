using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Task.Features.GettingPageTasks.V1
{
    using CRM.Task.Features;
    using CRM.Models;
    public record GetPageTasks(List<string>? Ids, string search = "") : IQuery<GetPageTasksResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageTasksResult(List<TaskResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageTasksValidator : AbstractValidator<GetPageTasks>
    {
        public GetPageTasksValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageTasksHandler : IQueryHandler<GetPageTasks, GetPageTasksResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageTasksHandler> _logger;
        private readonly ISettings _settings;

        public GetPageTasksHandler(ApplicationDbContext context, ILogger<GetPageTasksHandler> logger, IMapper mapper,ISettings settings)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
        }

        public async Task<GetPageTasksResult> Handle(GetPageTasks request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageTasks), request);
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
            // The record a timeline asks for (ApplyFilters skips its nullable id columns), with the
            // leads converted into it (RecordActivityFilter).
            var links = global::CRM.Task.RecordActivityFilter.Read(request.grpcReq?.Filters);
            var onRecord = global::CRM.Task.RecordActivityFilter.Apply(
                _context.Set<Task>().AsNoTracking().Include(t => t.Activity).Include(t => t.TaskPriority)
                    .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.search) || x.Description == request.search)),
                _context, links);
            var query = onRecord
                 .ApplyCrmFilters<Task, Guid>(global::CRM.Task.RecordActivityFilter.WithoutRecordKeys(request.grpcReq?.Filters), _logger)
                 .ApplyOrdersOrNewest<Task, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync();

            var rows = await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync(cancellationToken);
            await global::CRM.Task.RecordActivityFilter.FillFromConvertedLeadsAsync(_context, rows, t => t.LeadId, (t, lead) =>
            {
                t.ContactId ??= lead.ContactId;
                t.AccountId ??= lead.AccountId;
                t.OpportunityId ??= lead.OpportunityId;
            }, cancellationToken);
            global::CRM.Task.RecordActivityFilter.NameRecord(rows, links, t => (t.LeadId, t.ContactId, t.AccountId, t.OpportunityId),
                (t, l) => { (t.LeadId, t.ContactId, t.AccountId, t.OpportunityId) = l; });
            var entries = rows.Select(f => _mapper.Map<TaskResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageTasksResult(entries, pageInfo);
        }
    }
}
