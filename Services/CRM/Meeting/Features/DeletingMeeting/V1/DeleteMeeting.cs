

    using Ardalis.GuardClauses;
    using BuildingBlocks.Core.CQRS;
    using BuildingBlocks.Core.Event;
    using FluentValidation;
    using CRM.Data;

    namespace CRM.Meeting.Features.DeletingMeeting.V1
    {
        public record DeleteMeeting(Guid Id) : ICommand<MeetingResult>, IInternalCommand;

        public record MeetingDeletedDomainEvent : MeetingResult, IDomainEvent;

        public class DeleteMeetingValidator : AbstractValidator<DeleteMeeting>
        {
            public DeleteMeetingValidator()
            {
                RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");

            }
        }

        public class DeleteMeetingHandler : ICommandHandler<DeleteMeeting, MeetingResult>
        {
            private readonly ApplicationDbContext _context;
            private readonly ILogger<DeleteMeetingHandler> _logger;
            private readonly IMapper _mapper;
            private readonly IMeetingValidations _validations;
            public DeleteMeetingHandler(ApplicationDbContext context, ILogger<DeleteMeetingHandler> logger, IMapper mapper, IMeetingValidations validations)
            {
                _context = context;
                _logger = logger;
                _mapper = mapper;
                _validations = validations;
            }
            public async Task<MeetingResult> Handle(DeleteMeeting request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteMeeting), request);
                Guard.Against.Null(request, nameof(request));
                var exist = await _context.Set<Models.Meeting>().FindAsync(request.Id, cancellationToken);
                if (exist is null)
                {
                    throw new BuildingBlocks.Exceptions.ServiceDomainException($"No record was found with id({request.Id}) !");
                }

                 await _validations.DeleteValidation(request, cancellationToken);

                _context.Remove(exist);
                var entry = exist;
                var _event = _mapper.Map<MeetingDeletedDomainEvent>(entry);
                entry.AddDomainEvent(_event);
                return _mapper.Map<MeetingResult>(exist);
            }
        }
    }



    