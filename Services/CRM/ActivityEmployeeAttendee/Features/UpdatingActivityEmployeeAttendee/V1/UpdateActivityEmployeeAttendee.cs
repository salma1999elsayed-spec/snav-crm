using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityEmployeeAttendee.Features.UpdatingActivityEmployeeAttendee.V1;
using CRM.Models;
using CRM.ActivityEmployeeAttendees;
using BuildingBlocks.Web;

public record UpdateActivityEmployeeAttendee(Guid Id, Guid? ActivityId,
 Guid? UserId

  ) : ICommand<UpdateActivityEmployeeAttendeeResult>, IInternalCommand;

public record UpdateActivityEmployeeAttendeeResult(Guid Id, Guid? ActivityId, Guid? UserId);


public record ActivityEmployeeAttendeeUpdatedDomainEvent(Guid Id, Guid? ActivityId, Guid? UserId) : IDomainEvent;
    
public class UpdateActivityEmployeeAttendeeValidator : AbstractValidator<UpdateActivityEmployeeAttendee>
{
    public UpdateActivityEmployeeAttendeeValidator()
    {
        RuleFor(x => x.ActivityId) .NotNull();
        RuleFor(x => x.UserId).NotNull();
    }
}

public class UpdateActivityEmployeeAttendeeHandler : ICommandHandler<UpdateActivityEmployeeAttendee, UpdateActivityEmployeeAttendeeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateActivityEmployeeAttendeeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityEmployeeAttendeeValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateActivityEmployeeAttendeeHandler(ApplicationDbContext context, ILogger<UpdateActivityEmployeeAttendeeHandler> logger, IMapper mapper, IActivityEmployeeAttendeeValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateActivityEmployeeAttendeeResult> Handle(UpdateActivityEmployeeAttendee request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateActivityEmployeeAttendee), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityEmployeeAttendee>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        //await _validations.UpdateValidation(_mapper.Map<UpdateActivityEmployeeAttendee>(request), cancellationToken);



        var entry = exist with
        {
           ActivityId = request.ActivityId,
           TenantId=_userProvider.GetCurrentTenantId(),

             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "",
       
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<ActivityEmployeeAttendeeUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateActivityEmployeeAttendeeResult>(entry);
    }
}
