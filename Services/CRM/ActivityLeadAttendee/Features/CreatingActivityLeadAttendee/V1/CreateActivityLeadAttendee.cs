using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.ActivityLeadAttendee.Features.CreatingActivityLeadAttendee.V1;
using CRM.Models;

public record CreateActivityLeadAttendee(Guid ActivityId, Guid LeadId) : ICommand<ActivityLeadAttendeeResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record ActivityLeadAttendeeCreatedDomainEvent(Guid Id, Guid? ActivityId, Guid? LeadId) : IDomainEvent;

public class CreateActivityLeadAttendeeValidator : AbstractValidator<CreateActivityLeadAttendee>
{
    public CreateActivityLeadAttendeeValidator()
    {
        RuleFor(x => x.ActivityId).NotEmpty();
        RuleFor(x => x.LeadId).NotEmpty();
    }
}

public class CreateActivityLeadAttendeeHandler : ICommandHandler<CreateActivityLeadAttendee, ActivityLeadAttendeeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateActivityLeadAttendeeHandler> _logger;
    private readonly IMapper _mapper;
    public CreateActivityLeadAttendeeHandler(ApplicationDbContext context, ILogger<CreateActivityLeadAttendeeHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<ActivityLeadAttendeeResult> Handle(CreateActivityLeadAttendee request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateActivityLeadAttendee), request);
        Guard.Against.Null(request, nameof(request));

        var activityExists = await _context.Set<Activity>().AnyAsync(x => x.Id == request.ActivityId, cancellationToken);
        if (!activityExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Activity with this Id ({request.ActivityId})");

        var leadExists = await _context.Set<Lead>().AnyAsync(x => x.Id == request.LeadId, cancellationToken);
        if (!leadExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Lead with this Id ({request.LeadId})");

        var duplicate = await _context.Set<CRM.Models.ActivityLeadAttendee>()
            .AnyAsync(x => x.ActivityId == request.ActivityId && x.LeadId == request.LeadId, cancellationToken);
        if (duplicate)
            throw new Exceptions.ActivityLeadAttendeeAlreadyExistsException();

        var newEntity = new CRM.Models.ActivityLeadAttendee
        {
            Id = request.Id,
            ActivityId = request.ActivityId,
            LeadId = request.LeadId
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        // A converted lead's meeting is on the account, contact and opportunity it became.
        var links = await CRM.Task.ActivityLinks.CompleteAsync(_context, new CRM.Task.ActivityRecordLinks(request.LeadId, null, null, null), cancellationToken);
        if (links.AccountId.HasValue || links.OpportunityId.HasValue)
        {
            var activity = await _context.Set<Activity>().FindAsync(new object[] { request.ActivityId }, cancellationToken);
            if (activity is not null)
            {
                activity.AccountId ??= links.AccountId;
                activity.OpportunityId ??= links.OpportunityId;
            }
        }
        if (links.ContactId.HasValue && !await _context.Set<CRM.Models.ActivityContactAttendee>()
                .AnyAsync(a => a.ActivityId == request.ActivityId && a.ContactId == links.ContactId.Value, cancellationToken))
        {
            await _context.AddAsync(new CRM.Models.ActivityContactAttendee { ActivityId = request.ActivityId, ContactId = links.ContactId.Value }, cancellationToken);
        }
        // A meeting with a New lead is the first contact with it.
        await CRM.Leads.LeadStatusRules.MarkContactedIfNewAsync(_context, request.LeadId, cancellationToken);
        var _event = _mapper.Map<ActivityLeadAttendeeCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<ActivityLeadAttendeeResult>(entry);
    }
}