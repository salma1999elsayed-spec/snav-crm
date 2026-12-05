using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.ActivityType.Features.CreatingActivityType.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateActivityType(string? Code,
 string Description,
  string? ArabicDescription
  
  
    ) : ICommand<CreateActivityTypeResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateActivityTypeResult(Guid Id,
    string? Code,
     string Description,
  string? ArabicDescription
  
  
    );


public record ActivityTypeCreatedDomainEvent(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
   ) : IDomainEvent;

public class CreateActivityTypeValidator : AbstractValidator<CreateActivityType>
{
    public CreateActivityTypeValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateActivityTypeHandler : ICommandHandler<CreateActivityType, CreateActivityTypeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateActivityTypeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityTypeValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateActivityTypeHandler(ApplicationDbContext context, ILogger<CreateActivityTypeHandler> logger, IMapper mapper, IActivityTypeValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateActivityTypeResult> Handle(CreateActivityType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateActivityType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityType>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("ActivityType Id already exists!");
            throw new Exceptions.ActivityTypeAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<ActivityType>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<ActivityTypeCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateActivityTypeResult>(dataa);
    }
}
