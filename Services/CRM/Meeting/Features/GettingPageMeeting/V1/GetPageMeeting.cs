using CRM.Shared;


using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using BuildingBlocks.Web;

namespace CRM.Meeting.Features.GettingPageMeeting.V1
{
    public record GetPageMeeting(List<string>? Ids, string search = "") : IQuery<GetPageMeetingResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }

    public record GetPageMeetingResult(List<MeetingResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageMeetingValidator : AbstractValidator<GetPageMeeting>
    {
        public GetPageMeetingValidator()
        {

        }
    }

    public class GetPageMeetingHandler : IQueryHandler<GetPageMeeting, GetPageMeetingResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageMeetingHandler> _logger;
        private readonly ISettings _settings;

        private readonly ICurrentTenantAndUserProvider _userProvider;

        public GetPageMeetingHandler(ApplicationDbContext context, ILogger<GetPageMeetingHandler> logger, IMapper mapper, ISettings settings, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _userProvider = userProvider;
        }

        public async Task<GetPageMeetingResult> Handle(GetPageMeeting request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageMeeting), request);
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
            var query = (_context.Set<Models.Meeting>().Include(x => x.Contact)
                .Where(u => u.CreatedBy == userId)
                .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.search) ||
                                (x.Title != null && x.Title.Contains(request.search)) ||
                                (x.Description != null && x.Description.Contains(request.search))))
                .ApplyCrmFilters<Models.Meeting, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                .ApplyOrdersOrNewest<Models.Meeting, Guid>(request.grpcReq?.Orders ?? new(), _logger));

            var count = await query.CountAsync();

            var entries = (await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<MeetingResult>(f)).ToList();

            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageMeetingResult(entries, pageInfo);
        }

    }

}


