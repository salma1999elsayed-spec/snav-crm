using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.OpportunityStage.Features.GettingAllOpportunityStage.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllOpportunityStage(List<string>? Ids, string search = "") : IQuery<GetAllOpportunityStageResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllOpportunityStageResult(List<OpportunityStageResult> Items);


 
    public class GetAllOpportunityStageValidator : AbstractValidator<GetAllOpportunityStage>
    {
        public GetAllOpportunityStageValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllOpportunityStageHandler : IQueryHandler<GetAllOpportunityStage, GetAllOpportunityStageResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllOpportunityStageHandler> _logger;

        public GetAllOpportunityStageHandler(ApplicationDbContext context, ILogger<GetAllOpportunityStageHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllOpportunityStageResult> Handle(GetAllOpportunityStage request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllOpportunityStage), request);
            Guard.Against.Null(request, nameof(request));
            List<OpportunityStage> OpportunityStages = new List<OpportunityStage>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<OpportunityStage> OpportunityStages1 = _context.Set<OpportunityStage>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await OpportunityStages1
                    .ApplyFilters<OpportunityStage, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<OpportunityStage, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<OpportunityStageResult> entries =new List<OpportunityStageResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<OpportunityStageResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = OpportunityStages.Select(f => _mapper.Map<OpportunityStageItemDto>(f)).ToList();

            return new GetAllOpportunityStageResult(entries);
        }
    }
}
