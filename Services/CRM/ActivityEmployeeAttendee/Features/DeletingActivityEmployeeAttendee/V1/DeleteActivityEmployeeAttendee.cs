using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.ActivityEmployeeAttendee;
using CRM.ActivityEmployeeAttendee.Features;
using CRM.Data;
using FluentValidation; 

namespace CRM.ActivityEmployeeAttendees.Features.DeletingActivityEmployeeAttendee.V1
{
    using CRM.Models;

    public record DeleteActivityEmployeeAttendee(Guid Id) : ICommand<ActivityEmployeeAttendeeResult>, IInternalCommand;


    public record ActivityEmployeeAttendeeDeletedDomainEvent : ActivityEmployeeAttendeeResult, IDomainEvent;

    public class DeleteActivityEmployeeAttendeeValidator : AbstractValidator<DeleteActivityEmployeeAttendee>
    {
        public DeleteActivityEmployeeAttendeeValidator()
        {
            RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

        }
    }

    //TODO delete operation should not be done if there was any operation related to this typec
    public class DeleteActivityEmployeeAttendeeHandler : ICommandHandler<DeleteActivityEmployeeAttendee, ActivityEmployeeAttendeeResult>
    {
        private readonly ApplicationDbContext _context;
        private readonly ILogger<DeleteActivityEmployeeAttendeeHandler> _logger;
        private readonly IMapper _mapper;
        private readonly IActivityEmployeeAttendeeValidations _validations;
        public DeleteActivityEmployeeAttendeeHandler(ApplicationDbContext context, ILogger<DeleteActivityEmployeeAttendeeHandler> logger, IMapper mapper, IActivityEmployeeAttendeeValidations validations)
        {
            _context = context;
            _logger = logger;
            _mapper = mapper;
            _validations = validations;
        }

        public async Task<ActivityEmployeeAttendeeResult> Handle(DeleteActivityEmployeeAttendee request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteActivityEmployeeAttendee), request);
            Guard.Against.Null(request, nameof(request));
            var exist = await _context.Set<ActivityEmployeeAttendee>().FindAsync(request.Id, cancellationToken);
            if (exist is null)
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
            }

            _context.Remove(exist);
            var entry = exist;
            var _event = _mapper.Map<ActivityEmployeeAttendeeDeletedDomainEvent>(entry);
            entry.AddDomainEvent(_event);
            return _mapper.Map<ActivityEmployeeAttendeeResult>(exist);
        }
    }
}
