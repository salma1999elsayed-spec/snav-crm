using CRM.Shared;


    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.SendEmail.Features.GettingPageSendEmail.V1
    {
        public record GetPageSendEmail(List<string>? Ids, string search = "") : IQuery<GetPageSendEmailResult>
        {
            public CommonGetPageReqDto? grpcReq { get; set; }
        }

        public record GetPageSendEmailResult(List<SendEmailResult> Items, CommonPageInfoResDto PageInfo);
        public class GetPageSendEmailValidator : AbstractValidator<GetPageSendEmail>
        {
            public GetPageSendEmailValidator()
            {

            }
        }

        public class GetPageSendEmailHandler : IQueryHandler<GetPageSendEmail, GetPageSendEmailResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetPageSendEmailHandler> _logger;
            private readonly ISettings _settings;

            public GetPageSendEmailHandler(ApplicationDbContext context, ILogger<GetPageSendEmailHandler> logger, IMapper mapper, ISettings settings)
            {
                _context = context;
                _logger = logger;
                _mapper = mapper;
                _settings = settings;
            }

            public async Task<GetPageSendEmailResult> Handle(GetPageSendEmail request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetPageSendEmail), request);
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
                var query = (_context.Set<Models.SendEmail>()
                    .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) : (string.IsNullOrEmpty(request.search) ||
                    (x.Email != null && x.Email.Contains(request.search)) ||
                                    (x.Name != null && x.Name.Contains(request.search)) ||
                                    (x.Type != null && x.Type.Contains(request.search)) ||
                                    (x.Subject != null && x.Subject.Contains(request.search))))
                    .ApplyCrmFilters<Models.SendEmail, Guid>(request.grpcReq?.Filters ?? new(), _logger)
                    .ApplyOrders<Models.SendEmail, Guid>(request.grpcReq?.Orders ?? new(), _logger));

                var count = await query.CountAsync();

                var entries = (await query
                    .OrderForPaging().Skip((pageIndex - 1) * pageSize)
                    .Take(pageSize)
                    .ToListAsync())
                    .Select(f => _mapper.Map<SendEmailResult>(f)).ToList();
            
                var pages = ((decimal)count / (decimal)pageSize);
                CommonPageInfoResDto pageInfo = new() { PageSize = pageSize, PageIndex = pageIndex, TotalItems = count, TotalPages = (int)Math.Ceiling(pages) };
                return new GetPageSendEmailResult(entries, pageInfo);
            }

        }

    }


    