using CRM.Shared;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;


namespace CRM.Account.Features.GettingPageAccounts.V1
{
    using BuildingBlocks.Web;
    using CRM.Account.Features;
    using CRM.Models;
    public record GetPageAccounts(List<string>? Ids, string search = "") : IQuery<GetPageAccountsResult>
    {
        public CommonGetPageReqDto? grpcReq { get; set; }
    }
    public record GetPageAccountsResult(List<AccountResult> Items, CommonPageInfoResDto PageInfo);
    public class GetPageAccountsValidator : AbstractValidator<GetPageAccounts>
    {
        public GetPageAccountsValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetPageAccountsHandler : IQueryHandler<GetPageAccounts, GetPageAccountsResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetPageAccountsHandler> _logger;
        private readonly ISettings _settings;

        private readonly IRecordVisibility _visibility;

        public GetPageAccountsHandler(ApplicationDbContext context, ILogger<GetPageAccountsHandler> logger, IMapper mapper, ISettings settings, IRecordVisibility visibility)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _settings = settings;
            _visibility = visibility;
        }

        public async Task<GetPageAccountsResult> Handle(GetPageAccounts request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageAccounts), request);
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

            var query = _context.Set<Account>()
                        .Include(t => t.AccountType)
                        .Include(t => t.Sector)
                        // Customers synced from the ERP (ErpId set) are shared master data, visible to every user.
                        .VisibleTo(visible, a => a.OwnerId, a => a.ErpId != null)
                        .Where(x =>
                            (request.Ids != null && request.Ids.Contains(x.Id.ToString())) ||
                            (string.IsNullOrEmpty(request.search) || (
                                (x.Name != null && x.Name.Contains(request.search)) ||
                                (x.Description != null && x.Description.Contains(request.search)) ||
                                (x.Code != null && x.Code.Contains(request.search)) ||
                                (x.ArabicDescription != null && x.ArabicDescription.Contains(request.search)) ||
                                (x.Email != null && x.Email.Contains(request.search)) ||
                                (x.Phone != null && x.Phone.Contains(request.search)) ||
                                (x.Fax != null && x.Fax.Contains(request.search)) ||
                                (x.Url != null && x.Url.Contains(request.search)) ||
                                (x.Address != null && x.Address.Contains(request.search)) ||
                                (x.Note != null && x.Note.Contains(request.search)) ||
                                (x.OwnerName != null && x.OwnerName.Contains(request.search)) ||
                                (x.BoardChairmanName != null && x.BoardChairmanName.Contains(request.search)) ||
                                (x.HrdirectorName != null && x.HrdirectorName.Contains(request.search)) ||
                                (x.SalesDirectorName != null && x.SalesDirectorName.Contains(request.search)) ||
                                (x.ChiefExecutiveOfficerName != null && x.ChiefExecutiveOfficerName.Contains(request.search)) ||
                                (x.TrainingDirectorName != null && x.TrainingDirectorName.Contains(request.search)) ||
                                (x.ServiceSupportDirectorName != null && x.ServiceSupportDirectorName.Contains(request.search)) ||
                                (x.FinancialDirectorName != null && x.FinancialDirectorName.Contains(request.search)) ||
                                (x.ItdirectorName != null && x.ItdirectorName.Contains(request.search)) ||
                                (x.OperationsDirectorName != null && x.OperationsDirectorName.Contains(request.search)) ||
                                (x.Environment != null && x.Environment.Contains(request.search)) ||
                                (x.LocationOnMap != null && x.LocationOnMap.Contains(request.search)) ||
                                (x.CityId != null && x.CityId.Contains(request.search))
                            ))
                        )
                        .ApplyCrmFilters<Account, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                        .ApplyOrdersOrNewest<Account, Guid>(request.grpcReq?.Orders ?? new(), _logger);
                                            

            var count = await query.CountAsync();

            var entries=(await query
                .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync())
                .Select(f => _mapper.Map<AccountResult>(f)).ToList();
            var pages = ((decimal)count / (decimal)pageSize);
            CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
            return new GetPageAccountsResult(entries, pageInfo);
        }
    }
}
