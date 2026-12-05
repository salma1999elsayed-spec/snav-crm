using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.ActivityType;
using CRM.ActivityType.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.ActivityTypes.Features.DeletingActivityType.V1
{
    using CRM.Models;

    public record DeleteActivityType(Guid Id) : ICommand<ActivityTypeResult>, IInternalCommand;


    public record ActivityTypeDeletedDomainEvent : ActivityTypeResult, IDomainEvent;

    public class DeleteActivityTypeValidator : AbstractValidator<DeleteActivityType>
    {
        public DeleteActivityTypeValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteActivityTypeHandler : ICommandHandler<DeleteActivityType, ActivityTypeResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteActivityTypeHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IActivityTypeValidations _validations;
        public DeleteActivityTypeHandler(ApplicationDbContext context, ILogger<DeleteActivityTypeHandler> logger, IMapper mapper, IActivityTypeValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<ActivityTypeResult> Handle(DeleteActivityType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteActivityType), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<ActivityType>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<ActivityTypeDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<ActivityTypeResult>(exist);
        }
    }
}
