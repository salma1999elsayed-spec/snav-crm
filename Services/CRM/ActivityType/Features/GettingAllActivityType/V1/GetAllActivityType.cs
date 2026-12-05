using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.ActivityType.Features.GettingAllActivityType.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllActivityType(List<string>? Ids, string search = "") : IQuery<GetAllActivityTypeResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllActivityTypeResult(List<ActivityTypeResult> Items);


 
    public class GetAllActivityTypeValidator : AbstractValidator<GetAllActivityType>
    {
        public GetAllActivityTypeValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllActivityTypeHandler : IQueryHandler<GetAllActivityType, GetAllActivityTypeResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllActivityTypeHandler> _logger;

        public GetAllActivityTypeHandler(ApplicationDbContext context, ILogger<GetAllActivityTypeHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllActivityTypeResult> Handle(GetAllActivityType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllActivityType), request);
            Guard.Against.Null(request, nameof(request));
            List<ActivityType> activityTypes = new List<ActivityType>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<ActivityType> activityTypes1 = _context.Set<ActivityType>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));
            var dfsdfsdfd = (await activityTypes1
                    .ApplyFilters<ActivityType, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<ActivityType, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<ActivityTypeResult> entries =new List<ActivityTypeResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<ActivityTypeResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = activityTypes.Select(f => _mapper.Map<ActivityTypeItemDto>(f)).ToList();

            return new GetAllActivityTypeResult(entries);
        }
    }
}
