using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityContactAttendee.Features.UpdatingActivityContactAttendee.V1;
using CRM.Models;
public record UpdateActivityContactAttendee(Guid Id, Guid ContactId) : ICommand<UpdateActivityContactAttendeeResult>, IInternalCommand;
public record UpdateActivityContactAttendeeResult(Guid Id, Guid? ActivityId, Guid? ContactId);
public record ActivityContactAttendeeUpdatedDomainEvent(Guid Id, Guid? ActivityId, Guid? ContactId) : IDomainEvent;
public class UpdateActivityContactAttendeeValidator : AbstractValidator<UpdateActivityContactAttendee>
{
    public UpdateActivityContactAttendeeValidator()
    {
        RuleFor(x => x.ContactId).NotEmpty();
    }
}
public class UpdateActivityContactAttendeeHandler : ICommandHandler<UpdateActivityContactAttendee, UpdateActivityContactAttendeeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateActivityContactAttendeeHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateActivityContactAttendeeHandler(ApplicationDbContext context, ILogger<UpdateActivityContactAttendeeHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }
    public async System.Threading.Tasks.Task<UpdateActivityContactAttendeeResult> Handle(UpdateActivityContactAttendee request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateActivityContactAttendee), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityContactAttendee>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }
        var entry = exist with
        {
            ContactId = request.ContactId,
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<ActivityContactAttendeeUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<UpdateActivityContactAttendeeResult>(entry);
    }
}