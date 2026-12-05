using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.ActivityState.Features.GettingAllActivityState.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllActivityState(List<string>? Ids, string search = "") : IQuery<GetAllActivityStateResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllActivityStateResult(List<ActivityStateResult> Items);


 
    public class GetAllActivityStateValidator : AbstractValidator<GetAllActivityState>
    {
        public GetAllActivityStateValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllActivityStateHandler : IQueryHandler<GetAllActivityState, GetAllActivityStateResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllActivityStateHandler> _logger;

        public GetAllActivityStateHandler(ApplicationDbContext context, ILogger<GetAllActivityStateHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllActivityStateResult> Handle(GetAllActivityState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllActivityState), request);
            Guard.Against.Null(request, nameof(request));
            List<ActivityState> ActivityStates = new List<ActivityState>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<ActivityState> ActivityStates1 = _context.Set<ActivityState>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));
            var dfsdfsdfd = (await ActivityStates1
                    .ApplyFilters<ActivityState, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<ActivityState, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<ActivityStateResult> entries =new List<ActivityStateResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<ActivityStateResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = ActivityStates.Select(f => _mapper.Map<ActivityStateItemDto>(f)).ToList();

            return new GetAllActivityStateResult(entries);
        }
    }
}
