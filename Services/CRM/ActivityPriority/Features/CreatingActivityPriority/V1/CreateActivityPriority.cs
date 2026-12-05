using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.ActivityPriority.Features.CreatingActivityPriority.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateActivityPriority(string? Code,
 string Description,
  string? ArabicDescription
  
  
    ) : ICommand<CreateActivityPriorityResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateActivityPriorityResult(Guid Id,
    string? Code,
     string Description,
  string? ArabicDescription
  
  
    );


public record ActivityPriorityCreatedDomainEvent(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  ) : IDomainEvent;

public class CreateActivityPriorityValidator : AbstractValidator<CreateActivityPriority>
{
    public CreateActivityPriorityValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateActivityPriorityHandler : ICommandHandler<CreateActivityPriority, CreateActivityPriorityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateActivityPriorityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityPriorityValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateActivityPriorityHandler(ApplicationDbContext context, ILogger<CreateActivityPriorityHandler> logger, IMapper mapper, IActivityPriorityValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateActivityPriorityResult> Handle(CreateActivityPriority request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateActivityPriority), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityPriority>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("ActivityPriority Id already exists!");
            throw new Exceptions.ActivityPriorityAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<ActivityPriority>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<ActivityPriorityCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateActivityPriorityResult>(dataa);
    }
}
