using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.ActivityEmployeeAttendee.Features.CreatingActivityEmployeeAttendee.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateActivityEmployeeAttendee( 

          Guid? ActivityId,
 Guid? UserId 
    ) : ICommand<CreateActivityEmployeeAttendeeResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateActivityEmployeeAttendeeResult(Guid Id,
          Guid? ActivityId,
 Guid? UserId

    );


public record ActivityEmployeeAttendeeCreatedDomainEvent(Guid Id,
              Guid? ActivityId,
 Guid? UserId
) : IDomainEvent;

public class CreateActivityEmployeeAttendeeValidator : AbstractValidator<CreateActivityEmployeeAttendee>
{
    public CreateActivityEmployeeAttendeeValidator()
    {
        RuleFor(x => x.ActivityId ).NotNull();
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.UserId).NotNull();
        //RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateActivityEmployeeAttendeeHandler : ICommandHandler<CreateActivityEmployeeAttendee, CreateActivityEmployeeAttendeeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateActivityEmployeeAttendeeHandler> _logger;
    private readonly IMapper _mapper;
    //private readonly IActivityEmployeeAttendeeValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateActivityEmployeeAttendeeHandler(ApplicationDbContext context, ILogger<CreateActivityEmployeeAttendeeHandler> logger, IMapper mapper, IActivityEmployeeAttendeeValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        //_validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateActivityEmployeeAttendeeResult> Handle(CreateActivityEmployeeAttendee request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateActivityEmployeeAttendee), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityEmployeeAttendee>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("ActivityEmployeeAttendee Id already exists!");
            throw new Exceptions.ActivityEmployeeAttendeeAlreadyExistsException();
        }
        //await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<ActivityEmployeeAttendee>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        //
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<ActivityEmployeeAttendeeCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateActivityEmployeeAttendeeResult>(dataa);
    }
}
