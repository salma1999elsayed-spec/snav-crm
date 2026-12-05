using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.TaskPriority.Features.GettingAllTaskPriority.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;

    public record GetAllTaskPriority(List<string>? Ids, string search = "") : IQuery<GetAllTaskPriorityResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllTaskPriorityResult(List<TaskPriorityResult> Items);


 
    public class GetAllTaskPriorityValidator : AbstractValidator<GetAllTaskPriority>
    {
        public GetAllTaskPriorityValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllTaskPriorityHandler : IQueryHandler<GetAllTaskPriority, GetAllTaskPriorityResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllTaskPriorityHandler> _logger;

        public GetAllTaskPriorityHandler(ApplicationDbContext context, ILogger<GetAllTaskPriorityHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllTaskPriorityResult> Handle(GetAllTaskPriority request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllTaskPriority), request);
            Guard.Against.Null(request, nameof(request));
            List<TaskPriority> TaskPrioritys = new List<TaskPriority>();

            var filters = request.grpcReq?.Filters;
 

            IQueryable<TaskPriority> TaskPrioritys1 = _context.Set<TaskPriority>()
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));


            var dfsdfsdfd = (await TaskPrioritys1
                    .ApplyFilters<TaskPriority, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrders<TaskPriority, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<TaskPriorityResult> entries =new List<TaskPriorityResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<TaskPriorityResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = TaskPrioritys.Select(f => _mapper.Map<TaskPriorityItemDto>(f)).ToList();

            return new GetAllTaskPriorityResult(entries);
        }
    }
}
