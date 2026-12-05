

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using FluentValidation;
    using Microsoft.EntityFrameworkCore;
    using CRM.Data;

    namespace CRM.OpportunityState.Features.GettingAllOpportunityState.V1
    {
        public record GetAllOpportunityState(List<string>? Ids, string search = "") : IQuery<GetAllOpportunityStateResult>
        {
            public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
        }

        public record GetAllOpportunityStateResult(List<OpportunityStateResult> Items);

        public class GetAllOpportunityStateValidator : AbstractValidator<GetAllOpportunityState>
        {
            public GetAllOpportunityStateValidator()
            {
            }
        }

        public class GetAllOpportunityStateHandler : IQueryHandler<GetAllOpportunityState, GetAllOpportunityStateResult>
        {
            private readonly IMapper _mapper;
            private readonly ApplicationDbContext _context;
            private readonly ILogger<GetAllOpportunityStateHandler> _logger;

            public GetAllOpportunityStateHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetAllOpportunityStateHandler> logger)
            {
                _mapper = mapper;
                _context = context;
                _logger = logger;
            }

            public async Task<GetAllOpportunityStateResult> Handle(GetAllOpportunityState request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllOpportunityState), request);
                Guard.Against.Null(request, nameof(request));
                var filters = request.grpcReq?.Filters;

                IQueryable<Models.OpportunityState> OpportunityStatesObj = _context.Set<Models.OpportunityState>()
                                .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                    (string.IsNullOrEmpty(request.search) || x.Name.Contains(request.search)));

                var FiltersObj = (await OpportunityStatesObj
                        .ApplyFilters<Models.OpportunityState, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                    .ApplyOrders<Models.OpportunityState, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                    .ToListAsync());

                List<OpportunityStateResult> entries = new List<OpportunityStateResult>();
                try
                {
                    entries = FiltersObj.Select(f => _mapper.Map<OpportunityStateResult>(f)).ToList();

                }
                catch (Exception ex)
                {
                    var df = ex.ToString();
                }
                
                return new GetAllOpportunityStateResult(entries);

            }
        }
    }



    