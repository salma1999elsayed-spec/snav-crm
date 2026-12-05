using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Activity.Features.GettingPageActivitys.V1
{
    using BuildingBlocks.Web;
    using CRM.Activity.Features;
    using CRM.Models;
    public record GetPageActivitys(List<string>? Ids, string search = "") : IQuery<GetPageActivitysResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageActivitysResult(List<ActivityResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageActivitysValidator : AbstractValidator<GetPageActivitys>
    {
        public GetPageActivitysValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageActivitysHandler : IQueryHandler<GetPageActivitys, GetPageActivitysResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageActivitysHandler> _logger;
        private readonly ISettings _settings;

        private readonly ICurrentTenantAndUserProvider _userProvider;
        public GetPageActivitysHandler(ApplicationDbContext context, ILogger<GetPageActivitysHandler> logger, IMapper mapper, ISettings settings, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _userProvider = userProvider;
        }

        public async Task<GetPageActivitysResult> Handle(GetPageActivitys request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageActivitys), request);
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

            var userId = _userProvider.GetCurrentUserId();

            // The record a timeline asks for (ApplyFilters skips its nullable id columns), with the
            // leads converted into it (RecordActivityFilter).
            var links = global::CRM.Task.RecordActivityFilter.Read(request.grpcReq?.Filters);
            var onRecord = links.Any;
            var query = global::CRM.Task.RecordActivityFilter.Apply(_context.Set<Activity>().AsNoTracking(), _context, links)
                         .Include(t => t.Account)
                         .Include(t => t.ActivityPriority)
                         .Include(t => t.ActivityState)
                         .Include(t => t.ActivityType)
                         // A record's timeline holds everyone's meetings, as it holds everyone's tasks;
                         // the activities list on its own stays the user's.
                         .Where(u => onRecord || u.CreatedBy == userId)
                         .Where(x =>
                             (request.Ids != null && request.Ids.Contains(x.Id.ToString())) ||
                             (string.IsNullOrEmpty(request.search) || (
                                 (x.Code != null && x.Code.Contains(request.search)) ||
                                 (x.Description != null && x.Description.Contains(request.search)) ||
                                 (x.ArabicDescription != null && x.ArabicDescription.Contains(request.search)) ||
                                 (x.Subject != null && x.Subject.Contains(request.search)) ||
                                 (x.Agenda != null && x.Agenda.Contains(request.search)) ||
                                 (x.Summary != null && x.Summary.Contains(request.search)) ||
                                 (x.Result != null && x.Result.Contains(request.search)) ||
                                 (x.Interest != null && x.Interest.Contains(request.search)) ||
                                 (x.NextSteps != null && x.NextSteps.Contains(request.search)) ||
                                 (x.ActionPoints != null && x.ActionPoints.Contains(request.search)) ||
                                 (x.AttachedFileName != null && x.AttachedFileName.Contains(request.search))
                             ))
                         )
                         .ApplyCrmFilters<Activity, Guid>(global::CRM.Task.RecordActivityFilter.WithoutRecordKeys(request.grpcReq?.Filters), _logger)
                         .ApplyOrdersOrNewest<Activity, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync();

            var rows = await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync(cancellationToken);
            await global::CRM.Task.RecordActivityFilter.FillFromConvertedLeadsAsync(_context, rows, a => a.LeadId, (a, lead) =>
            {
                a.ContactId ??= lead.ContactId;
                a.AccountId ??= lead.AccountId;
                a.OpportunityId ??= lead.OpportunityId;
            }, cancellationToken);
            global::CRM.Task.RecordActivityFilter.NameRecord(rows, links, a => (a.LeadId, a.ContactId, a.AccountId, a.OpportunityId),
                (a, l) => { (a.LeadId, a.ContactId, a.AccountId, a.OpportunityId) = l; });
            var entries = rows.Select(f => _mapper.Map<ActivityResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageActivitysResult(entries, pageInfo);
        }
    }
}
