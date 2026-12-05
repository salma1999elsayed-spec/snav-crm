using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Leads.Features.GettingPageLead.V1
{
    using BuildingBlocks.EFCore;
    using BuildingBlocks.Web;
    using CRM.Models;
    using CRM.UserManagement.Models;

    public record GetPageLead(List<string>? Ids, string search = "", int pageIndex = 1, int pageSize = 10) : IQuery<GetPageLeadResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageLeadResult(List<LeadResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageContactsValidator : AbstractValidator<GetPageLead>
    {
        public GetPageContactsValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageLeadHandler : IQueryHandler<GetPageLead, GetPageLeadResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageLeadHandler> _logger;
        private readonly ISettings _settings;

        private readonly IRecordVisibility _visibility;

        public GetPageLeadHandler(ApplicationDbContext context, ILogger<GetPageLeadHandler> logger, IMapper mapper, ISettings settings, IRecordVisibility visibility)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _visibility = visibility;
        }

        public async Task<GetPageLeadResult> Handle(GetPageLead request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageLead), request);
            //Guard.Against.Null(request, nameof(request));
            int grpcReqPageSize = (int)(request.grpcReq?.PageSize ?? request.pageSize);
            int grpcReqPageIndex = (int)(request.grpcReq?.PageIndex ?? request.pageIndex);
            int minPageSize = _settings.MinPageSize;
            int maxPageSize = _settings.MaxPageSize;
            int defaultPageSize = _settings.DefaultPageSize;

            // Clamped, not discarded. This used to read "> min && < max ? requested : default", so a
            // caller asking for more than MaxPageSize silently got DefaultPageSize — ten rows for a
            // request for a thousand, with pageInfo still reporting the true total. Too small still
            // falls back to the default; too large now gives as much as the server will serve.
            int pageSize = grpcReqPageSize <= minPageSize ? defaultPageSize : Math.Min(grpcReqPageSize, maxPageSize);
            int pageIndex = grpcReqPageIndex > 0 ? grpcReqPageIndex : 1;

            // The user's own leads, their reports' and their department's (all for an admin); the tenant query
            // filter limits this to the caller's tenant.
            var visible = await _visibility.GetAsync(cancellationToken);
            var query = _context.Set<Lead>()
                        .Include(t => t.Account)
                        .Include(t => t.LeadState)
                        .Include(t => t.LeadSource)
                        .Include(t => t.LeadType)
                        .AsNoTracking()
                        .VisibleTo(visible, l => l.OwnerId);

            if (request.Ids != null && request.Ids.Any())
            {
                query = query.Where(l => request.Ids.Contains(l.Id.ToString()));
            }

            if (!string.IsNullOrEmpty(request.search))
            {
                var s = request.search.Trim();
                query = query.Where(x =>
                    (x.Code != null && x.Code.Contains(s)) ||
                    (x.Description != null && x.Description.Contains(s)) ||
                    (x.ArabicDescription != null && x.ArabicDescription.Contains(s)) ||
                    (x.Note != null && x.Note.Contains(s)) ||
                    (x.CurrencyId != null && x.CurrencyId.Contains(s)) ||
                    (x.AssignTo != null && x.AssignTo.Contains(s)) ||
                    (x.Company != null && x.Company.Contains(s)) ||
                    (x.FirstName != null && x.FirstName.Contains(s)) ||
                    (x.LastName != null && x.LastName.Contains(s)) ||
                    // Email, Phone and Title are columns on the Leads list, so someone reading a
                    // row and typing what they see there expects the search to find it. They were
                    // the only visible columns the search did not cover.
                    (x.Email != null && x.Email.Contains(s)) ||
                    (x.Phone != null && x.Phone.Contains(s)) ||
                    (x.Title != null && x.Title.Contains(s))
                );
            }

            query = query.ApplyCrmFilters<Lead, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                         .ApplyOrdersOrNewest<Lead, Guid>(request.grpcReq?.Orders ?? new(), _logger);


            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<LeadResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageLeadResult(entries, pageInfo);
        }
    }
}
