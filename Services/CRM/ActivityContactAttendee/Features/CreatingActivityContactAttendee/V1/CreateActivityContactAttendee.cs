using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.ActivityContactAttendee.Features.CreatingActivityContactAttendee.V1;
using CRM.Models;

public record CreateActivityContactAttendee(Guid ActivityId, Guid ContactId) : ICommand<CreateActivityContactAttendeeResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateActivityContactAttendeeResult(Guid Id, Guid? ActivityId, Guid? ContactId);
public record ActivityContactAttendeeCreatedDomainEvent(Guid Id, Guid? ActivityId, Guid? ContactId) : IDomainEvent;

public class CreateActivityContactAttendeeValidator : AbstractValidator<CreateActivityContactAttendee>
{
    public CreateActivityContactAttendeeValidator()
    {
        RuleFor(x => x.ActivityId).NotEmpty();
        RuleFor(x => x.ContactId).NotEmpty();
    }
}

public class CreateActivityContactAttendeeHandler : ICommandHandler<CreateActivityContactAttendee, CreateActivityContactAttendeeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateActivityContactAttendeeHandler> _logger;
    private readonly IMapper _mapper;
    public CreateActivityContactAttendeeHandler(ApplicationDbContext context, ILogger<CreateActivityContactAttendeeHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CreateActivityContactAttendeeResult> Handle(CreateActivityContactAttendee request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateActivityContactAttendee), request);
        Guard.Against.Null(request, nameof(request));

        var activityExists = await _context.Set<Activity>().AnyAsync(x => x.Id == request.ActivityId, cancellationToken);
        if (!activityExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Activity with this Id ({request.ActivityId})");

        var contactExists = await _context.Set<Contact>().AnyAsync(x => x.Id == request.ContactId, cancellationToken);
        if (!contactExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Contact with this Id ({request.ContactId})");

        var duplicate = await _context.Set<ActivityContactAttendee>()
            .AnyAsync(x => x.ActivityId == request.ActivityId && x.ContactId == request.ContactId, cancellationToken);
        if (duplicate)
            throw new Exceptions.ActivityContactAttendeeAlreadyExistsException();

        var newEntity = new ActivityContactAttendee
        {
            Id = request.Id,
            ActivityId = request.ActivityId,
            ContactId = request.ContactId
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        // A meeting with a contact is on its account too, so the account's timeline shows it.
        var activity = await _context.Set<Activity>().FindAsync(new object[] { request.ActivityId }, cancellationToken);
        if (activity is not null && !activity.AccountId.HasValue)
        {
            activity.AccountId = (await CRM.Task.ActivityLinks.CompleteAsync(_context,
                new CRM.Task.ActivityRecordLinks(null, request.ContactId, null, null), cancellationToken)).AccountId;
        }
        var _event = _mapper.Map<ActivityContactAttendeeCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<CreateActivityContactAttendeeResult>(entry);
    }
}