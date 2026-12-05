using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Mail.Features.GettingPageMails.V1
{
    using BuildingBlocks.Web;
    using CRM.Mail.Features;
    using CRM.Models;
    public record GetPageMails(List<string>? Ids, string search = "") : IQuery<GetPageMailsResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageMailsResult(List<MailResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageMailsValidator : AbstractValidator<GetPageMails>
    {
        public GetPageMailsValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageMailsHandler : IQueryHandler<GetPageMails, GetPageMailsResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageMailsHandler> _logger;
        private readonly ISettings _settings;
        private readonly ICurrentTenantAndUserProvider _userProvider;
        public GetPageMailsHandler(ApplicationDbContext context, ILogger<GetPageMailsHandler> logger, IMapper mapper, ISettings settings, ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _userProvider = userProvider;
        }

        public async Task<GetPageMailsResult> Handle(GetPageMails request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageMails), request);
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
            var query = _context.Set<Mail>()
                         .Include(t => t.Task)
                             .ThenInclude(t => t.TaskPriority)
                             .Where(x => x.ToUserId == _userProvider.GetCurrentUserId())
                         .Where(x =>
                             (request.Ids != null && request.Ids.Contains(x.Id.ToString())) ||
                             (string.IsNullOrEmpty(request.search) || (
                                 (x.Subject != null && x.Subject.Contains(request.search)) ||
                                 (x.FromUserId != null && x.FromUserId.Contains(request.search)) ||
                                 (x.ToUserId != null && x.ToUserId.Contains(request.search))
                             ))
                         )
                         .ApplyCrmFilters<Mail, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                         .ApplyOrders<Mail, Guid>(request.grpcReq?.Orders ?? new(), _logger);


            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<MailResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageMailsResult(entries, pageInfo);
        }
    }
}
