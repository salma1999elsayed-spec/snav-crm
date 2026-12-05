using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.TaskPriority.Features.CreatingTaskPriority.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateTaskPriority(string? Code,
 string Description,
  string? ArabicDescription
  
  
    ) : ICommand<CreateTaskPriorityResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateTaskPriorityResult(Guid Id,
    string? Code,
     string Description,
  string? ArabicDescription
  
  
    );


public record TaskPriorityCreatedDomainEvent(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  ) : IDomainEvent;

public class CreateTaskPriorityValidator : AbstractValidator<CreateTaskPriority>
{
    public CreateTaskPriorityValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateTaskPriorityHandler : ICommandHandler<CreateTaskPriority, CreateTaskPriorityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateTaskPriorityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ITaskPriorityValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateTaskPriorityHandler(ApplicationDbContext context, ILogger<CreateTaskPriorityHandler> logger, IMapper mapper, ITaskPriorityValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateTaskPriorityResult> Handle(CreateTaskPriority request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateTaskPriority), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<TaskPriority>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("TaskPriority Id already exists!");
            throw new Exceptions.TaskPriorityAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<TaskPriority>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<TaskPriorityCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateTaskPriorityResult>(dataa);
    }
}
