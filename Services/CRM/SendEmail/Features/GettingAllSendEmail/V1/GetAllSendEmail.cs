

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.SendEmail.Features.GettingAllSendEmail.V1
    {
        public record GetAllSendEmail(List<string>? Ids, string search = "") : IQuery<GetAllSendEmailResult>
        {
            public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
        }

        public record GetAllSendEmailResult(List<SendEmailResult> Items);

        public class GetAllSendEmailValidator : AbstractValidator<GetAllSendEmail>
        {
            public GetAllSendEmailValidator()
            {
            }
        }

        public class GetAllSendEmailHandler : IQueryHandler<GetAllSendEmail, GetAllSendEmailResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetAllSendEmailHandler> _logger;

            public GetAllSendEmailHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetAllSendEmailHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<GetAllSendEmailResult> Handle(GetAllSendEmail request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllSendEmail), request);
                Guard.Against.Null(request, nameof(request));
                var filters = request.grpcReq?.Filters;

                IQueryable<Models.SendEmail> SendEmailsObj = _context.Set<Models.SendEmail>()
                                .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                    (string.IsNullOrEmpty(request.search) ||
                                     (x.Email != null && x.Email.Contains(request.search)) ||
                                    (x.Name != null && x.Name.Contains(request.search)) ||
                                    (x.Type != null && x.Type.Contains(request.search)) ||
                                    (x.Subject != null && x.Subject.Contains(request.search))));

                var FiltersObj = (await SendEmailsObj
                        .ApplyFilters<Models.SendEmail, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                    .ApplyOrders<Models.SendEmail, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                    .ToListAsync());

                List<SendEmailResult> entries = new List<SendEmailResult>();
                try
                {
                    entries = FiltersObj.Select(f => _mapper.Map<SendEmailResult>(f)).ToList();

                }
                catch (Exception ex)
                {
                    var df = ex.ToString();
                }
                
                return new GetAllSendEmailResult(entries);

            }
        }
    }



    