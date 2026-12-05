using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.ActivityPriority.Features.GettingAllActivityPriority.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllActivityPriority(List<string>? Ids, string search = "") : IQuery<GetAllActivityPriorityResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllActivityPriorityResult(List<ActivityPriorityResult> Items);


 
    public class GetAllActivityPriorityValidator : AbstractValidator<GetAllActivityPriority>
    {
        public GetAllActivityPriorityValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllActivityPriorityHandler : IQueryHandler<GetAllActivityPriority, GetAllActivityPriorityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllActivityPriorityHandler> _logger;

        public GetAllActivityPriorityHandler(ApplicationDbContext context, ILogger<GetAllActivityPriorityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllActivityPriorityResult> Handle(GetAllActivityPriority request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllActivityPriority), request);
            Guard.Against.Null(request, nameof(request));
            List<ActivityPriority> ActivityPrioritys = new List<ActivityPriority>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<ActivityPriority> ActivityPrioritys1 = _context.Set<ActivityPriority>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await ActivityPrioritys1
                    .ApplyFilters<ActivityPriority, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<ActivityPriority, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<ActivityPriorityResult> entries =new List<ActivityPriorityResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<ActivityPriorityResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = ActivityPrioritys.Select(f => _mapper.Map<ActivityPriorityItemDto>(f)).ToList();

            return new GetAllActivityPriorityResult(entries);
        }
    }
}
