using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens; 


namespace CRM.TaskPriority
{
    using CRM.Models;
    using CRM.Data;
    using CRM.TaskPriority.Features.CreatingTaskPriority.V1;
    using CRM.TaskPriority.Features.UpdatingTaskPriority.V1;
    using CRM.TaskPrioritys.Features.DeletingTaskPriority.V1;

    public interface ITaskPriorityValidations   
    {
        Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken);
        System.Threading.Tasks. Task AddValidation(CreateTaskPriority r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task UpdateValidation(UpdateTaskPriority r, CancellationToken cancellationToken);
        System.Threading.Tasks.Task DeleteValidation(DeleteTaskPriority r, CancellationToken cancellationToken);
    }

    public record TaskPriorityValidations : ITaskPriorityValidations
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<TaskPriorityValidations> _logger;
        private readonly IMapper _mapper;
        public TaskPriorityValidations(ApplicationDbContext context, ILogger<TaskPriorityValidations> logger, IMapper mapper)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
        }



        public async System.Threading.Tasks.Task AddValidation(CreateTaskPriority request, CancellationToken cancellationToken)
        {
            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<TaskPriority>().Where(x => x.Code == request.Code).FirstOrDefaultAsync(), cancellationToken).Item1;
                if (_Exists is not null)
                    throw new BuildingBlocks.Exceptions.ConflictException($"TaskPriority Code ({request.Code}) Already Exists ") 
                    { Errors = new Dictionary<string, string[]> { { nameof(request.Code), new[] { ($"TaskPriority Code ({request.Code}) Already Exists ") } } } };
            }
        }

        public async System.Threading.Tasks.Task UpdateValidation(UpdateTaskPriority request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<TaskPriority>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            if (!string.IsNullOrEmpty(request.Description))
            {
                var _Exists = (await _context.Set<TaskPriority>().Where(x => x.Code == request.Code 
                //&& request.Id != x.Id
                
                ).FirstOrDefaultAsync(), cancellationToken).Item1;
        

                if (_Exists is not null)
                {
                    if (_Exists.Id!=request.Id)
                    {
                        throw new BuildingBlocks.Exceptions.ConflictException("TaskPriority Code (" + request.Code + ") Already Exists")
                        {
                            Errors = new Dictionary<string, string[]>
                    { { nameof( request.Description), new[] { ("TaskPriority Code (" + request.Code     + ") Already Exists") } } }
                        };
                    }
                 

                }
                  
            }
        }

        public async System.Threading.Tasks.Task DeleteValidation(DeleteTaskPriority request, CancellationToken cancellationToken)
        {
            var exist = await _context.Set<TaskPriority>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
        }

        public async Task<bool> HasRelatedDataInNextSteps(Guid Id, CancellationToken cancellationToken)
        {
            return false;
        }

    }
}
