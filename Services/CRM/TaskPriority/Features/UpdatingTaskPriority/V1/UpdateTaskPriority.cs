using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.TaskPriority.Features.UpdatingTaskPriority.V1;
using CRM.Models;
using CRM.TaskPrioritys;
using BuildingBlocks.Web;

public record UpdateTaskPriority(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  
  ) : ICommand<UpdateTaskPriorityResult>, IInternalCommand;

public record UpdateTaskPriorityResult(string Id, string? Code, string Description, string? ArabicDescription  );


public record TaskPriorityUpdatedDomainEvent(string Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateTaskPriorityValidator : AbstractValidator<UpdateTaskPriority>
{
    public UpdateTaskPriorityValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateTaskPriorityHandler : ICommandHandler<UpdateTaskPriority, UpdateTaskPriorityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateTaskPriorityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ITaskPriorityValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateTaskPriorityHandler(ApplicationDbContext context, ILogger<UpdateTaskPriorityHandler> logger, IMapper mapper, ITaskPriorityValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateTaskPriorityResult> Handle(UpdateTaskPriority request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateTaskPriority), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<TaskPriority>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateTaskPriority>(request), cancellationToken);



        var entry = exist with
        {
            
            ArabicDescription=request.ArabicDescription,    
             Code=request.Code,
         
             Description=request.Description,   
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "0",
             
             
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<TaskPriorityUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateTaskPriorityResult>(entry);
    }
}
