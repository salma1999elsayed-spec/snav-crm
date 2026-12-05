using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Opportunity.Features.GettingAllOpportunity.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllOpportunity(List<string>? Ids, string search = "") : IQuery<GetAllOpportunityResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllOpportunityResult(List<OpportunityResult> Items);


 
    public class GetAllOpportunityValidator : AbstractValidator<GetAllOpportunity>
    {
        public GetAllOpportunityValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllOpportunityHandler : IQueryHandler<GetAllOpportunity, GetAllOpportunityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllOpportunityHandler> _logger;

        public GetAllOpportunityHandler(ApplicationDbContext context, ILogger<GetAllOpportunityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllOpportunityResult> Handle(GetAllOpportunity request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllOpportunity), request);
            Guard.Against.Null(request, nameof(request));
            List<Opportunity> Opportunitys = new List<Opportunity>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<Opportunity> Opportunitys1 = _context.Set<Opportunity>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await Opportunitys1
                    .ApplyFilters<Opportunity, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrdersOrNewest<Opportunity, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<OpportunityResult> entries =new List<OpportunityResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<OpportunityResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = Opportunitys.Select(f => _mapper.Map<OpportunityItemDto>(f)).ToList();

            return new GetAllOpportunityResult(entries);
        }
    }
}
