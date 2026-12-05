using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Task;
using CRM.Task.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.Tasks.Features.DeletingTask.V1
{
    using CRM.Models;

    public record DeleteTask(Guid Id) : ICommand<TaskResult>, IInternalCommand;


    public record TaskDeletedDomainEvent : TaskResult, IDomainEvent;

    public class DeleteTaskValidator : AbstractValidator<DeleteTask>
    {
        public DeleteTaskValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteTaskHandler : ICommandHandler<DeleteTask, TaskResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteTaskHandler> _logger;
        private readonly IMapper _mapper;
        private readonly ITaskValidations _validations;
        private readonly BuildingBlocks.Web.ICurrentTenantAndUserProvider _userProvider;
        public DeleteTaskHandler(ApplicationDbContext context, ILogger<DeleteTaskHandler> logger, IMapper mapper, ITaskValidations validations,
            BuildingBlocks.Web.ICurrentTenantAndUserProvider userProvider)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
            _userProvider = userProvider;
        }

        public async Task<TaskResult> Handle(DeleteTask request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteTask), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<Task>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }
            CRM.Task.ActivityOwnership.EnsureCanChange(_userProvider, exist.AssignedTo, exist.CreatedBy, "delete this task");

            // Its comments and the emails sent from it pointed at it with no cascade, so the database refused the delete.
            await CRM.Task.ActivityDeletion.UnlinkTaskAsync(_context, request.Id, cancellationToken);
            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<TaskDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<TaskResult>(exist);
        }
    }
}
