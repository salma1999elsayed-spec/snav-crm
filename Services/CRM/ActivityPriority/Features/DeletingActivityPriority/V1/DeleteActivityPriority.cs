using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.ActivityPriority;
using CRM.ActivityPriority.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.ActivityPrioritys.Features.DeletingActivityPriority.V1
{
    using CRM.Models;

    public record DeleteActivityPriority(Guid Id) : ICommand<ActivityPriorityResult>, IInternalCommand;


    public record ActivityPriorityDeletedDomainEvent : ActivityPriorityResult, IDomainEvent;

    public class DeleteActivityPriorityValidator : AbstractValidator<DeleteActivityPriority>
    {
        public DeleteActivityPriorityValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteActivityPriorityHandler : ICommandHandler<DeleteActivityPriority, ActivityPriorityResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteActivityPriorityHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IActivityPriorityValidations _validations;
        public DeleteActivityPriorityHandler(ApplicationDbContext context, ILogger<DeleteActivityPriorityHandler> logger, IMapper mapper, IActivityPriorityValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<ActivityPriorityResult> Handle(DeleteActivityPriority request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteActivityPriority), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<ActivityPriority>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<ActivityPriorityDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<ActivityPriorityResult>(exist);
        }
    }
}
