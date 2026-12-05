using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Contact.Features.GettingPageContacts.V1
{
    using BuildingBlocks.Web;
    using CRM.Contact.Features;
    using CRM.Models;
    public record GetPageContacts(List<string>? Ids, string search = "") : IQuery<GetPageContactsResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageContactsResult(List<ContactResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageContactsValidator : AbstractValidator<GetPageContacts>
    {
        public GetPageContactsValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageContactsHandler : IQueryHandler<GetPageContacts, GetPageContactsResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageContactsHandler> _logger;
        private readonly ISettings _settings;

        private readonly IRecordVisibility _visibility;

        public GetPageContactsHandler(ApplicationDbContext context, ILogger<GetPageContactsHandler> logger, IMapper mapper, ISettings settings, IRecordVisibility visibility)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _visibility = visibility;
        }

        public async Task<GetPageContactsResult> Handle(GetPageContacts request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageContacts), request);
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

            var visible = await _visibility.GetAsync(cancellationToken);
            var query = _context.Set<Contact>()
                          // Contacts synced from the ERP (ErpId set) are shared master data, visible to every user.
                          .VisibleTo(visible, c => c.OwnerId, c => c.ErpId != null)
                          .Where(x =>
                              (request.Ids != null && request.Ids.Contains(x.Id.ToString())) ||
                              (string.IsNullOrEmpty(request.search) || (
                                  (x.Code != null && x.Code.Contains(request.search)) ||
                                  (x.Title != null && x.Title.Contains(request.search)) ||
                                  (x.FullName != null && x.FullName.Contains(request.search)) ||
                                  (x.Email != null && x.Email.Contains(request.search)) ||
                                  (x.Phone != null && x.Phone.Contains(request.search)) ||
                                  (x.PhoneExtension != null && x.PhoneExtension.Contains(request.search)) ||
                                  (x.Fax != null && x.Fax.Contains(request.search)) ||
                                  (x.Mobile != null && x.Mobile.Contains(request.search)) ||
                                  (x.Position != null && x.Position.Contains(request.search))
                              ))
                          )
                          .ApplyCrmFilters<Contact, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                          .ApplyOrdersOrNewest<Contact, Guid>(request.grpcReq?.Orders ?? new(), _logger);

            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<ContactResult>(f)).ToList();
            await CRM.Contact.ContactReportsTo.FillNamesAsync(_context, entries, cancellationToken);
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageContactsResult(entries, pageInfo);
        }
    }
}
