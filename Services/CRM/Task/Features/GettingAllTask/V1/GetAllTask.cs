using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation; 
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
namespace CRM.Task.Features.GettingAllTask.V1
{
    using CRM.Models; 
    using BuildingBlocks.ServiceContracts.EfHelpers;
    using System.Linq; 
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using System;
    using System.Collections.Generic; 
    using System.Threading.Tasks;
    using Task = Models.Task;

    public record GetAllTask(List<string>? Ids, string search = "", Guid? LeadId = null) : IQuery<GetAllTaskResult>
    {
        public App.Grpc.Protobuf.Common.v1.DTO.CommonGetAllReqDto? grpcReq { get; set; }
    }
    public record GetAllTaskResult(List<TaskResult> Items);


 
    public class GetAllTaskValidator : AbstractValidator<GetAllTask>
    {
        public GetAllTaskValidator()
        {
            //RuleFor(x => x.Id).NotNull().WithMessage("Id is required!");
        }
    }
    public class GetAllTaskHandler : IQueryHandler<GetAllTask, GetAllTaskResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetAllTaskHandler> _logger;

        public GetAllTaskHandler(ApplicationDbContext context, ILogger<GetAllTaskHandler> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }

        public async Task<GetAllTaskResult> Handle(GetAllTask request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllTask), request);
            Guard.Against.Null(request, nameof(request));
            List<Task> Tasks = new List<Task>();

            var filters = request.grpcReq?.Filters;


            IQueryable<Task> Tasks1 = _context.Set<Task>().Include(t => t.Activity).Include(t => t.TaskPriority).Include(t => t.TaskPriority)
                              .Where(x => request.Ids != null ? request.Ids.Contains(x.Id.ToString()) :
                                  (string.IsNullOrEmpty(request.search) || x.Description.ToString() == request.search));

            if (request.LeadId.HasValue)
            {
                Tasks1 = Tasks1.Where(x => x.LeadId == request.LeadId.Value);
            }

            var dfsdfsdfd = (await Tasks1
                    .ApplyFilters<Task, Guid>(filters ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>(), _logger)
                  .ApplyOrdersOrNewest<Task, Guid>(request.grpcReq?.Orders ?? new Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropOrderValue>(), _logger)
                  .ToListAsync()) ;
            List<TaskResult> entries =new List<TaskResult>();   
            try
            {
                entries = dfsdfsdfd.Select(f => _mapper.Map<TaskResult>(f)).ToList();

            }
            catch (Exception ex)
            {
                var df=ex.ToString();
            }
 
    

            //var entries = Tasks.Select(f => _mapper.Map<TaskItemDto>(f)).ToList();

            return new GetAllTaskResult(entries);
        }
    }
}
