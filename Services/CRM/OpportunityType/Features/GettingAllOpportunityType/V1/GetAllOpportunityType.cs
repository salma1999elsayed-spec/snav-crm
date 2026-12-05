using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.OpportunityType.Features.GettingAllOpportunityType.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllOpportunityType(List<string>? Ids, string search = "") : IQuery<GetAllOpportunityTypeResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllOpportunityTypeResult(List<OpportunityTypeResult> Items);


 
    public class GetAllOpportunityTypeValidator : AbstractValidator<GetAllOpportunityType>
    {
        public GetAllOpportunityTypeValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllOpportunityTypeHandler : IQueryHandler<GetAllOpportunityType, GetAllOpportunityTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllOpportunityTypeHandler> _logger;

        public GetAllOpportunityTypeHandler(ApplicationDbContext context, ILogger<GetAllOpportunityTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllOpportunityTypeResult> Handle(GetAllOpportunityType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllOpportunityType), request);
            Guard.Against.Null(request, nameof(request));
            List<OpportunityType> OpportunityTypes = new List<OpportunityType>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<OpportunityType> OpportunityTypes1 = _context.Set<OpportunityType>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await OpportunityTypes1
                    .ApplyFilters<OpportunityType, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<OpportunityType, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<OpportunityTypeResult> entries =new List<OpportunityTypeResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<OpportunityTypeResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = OpportunityTypes.Select(f => _mapper.Map<OpportunityTypeItemDto>(f)).ToList();

            return new GetAllOpportunityTypeResult(entries);
        }
    }
}
