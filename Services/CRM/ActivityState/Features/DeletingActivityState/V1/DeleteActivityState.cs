using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.ActivityState;
using CRM.ActivityState.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.ActivityStates.Features.DeletingActivityState.V1
{
    using CRM.Models;

    public record DeleteActivityState(Guid Id) : ICommand<ActivityStateResult>, IInternalCommand;


    public record ActivityStateDeletedDomainEvent : ActivityStateResult, IDomainEvent;

    public class DeleteActivityStateValidator : AbstractValidator<DeleteActivityState>
    {
        public DeleteActivityStateValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteActivityStateHandler : ICommandHandler<DeleteActivityState, ActivityStateResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteActivityStateHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IActivityStateValidations _validations;
        public DeleteActivityStateHandler(ApplicationDbContext context, ILogger<DeleteActivityStateHandler> logger, IMapper mapper, IActivityStateValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<ActivityStateResult> Handle(DeleteActivityState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteActivityState), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<ActivityState>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<ActivityStateDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<ActivityStateResult>(exist);
        }
    }
}
