using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityPriority.Features.UpdatingActivityPriority.V1;
using CRM.Models;
using CRM.ActivityPrioritys;
using BuildingBlocks.Web;

public record UpdateActivityPriority(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  
  ) : ICommand<UpdateActivityPriorityResult>, IInternalCommand;

public record UpdateActivityPriorityResult(Guid Id, string? Code, string Description, string? ArabicDescription  );


public record ActivityPriorityUpdatedDomainEvent(Guid Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateActivityPriorityValidator : AbstractValidator<UpdateActivityPriority>
{
    public UpdateActivityPriorityValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateActivityPriorityHandler : ICommandHandler<UpdateActivityPriority, UpdateActivityPriorityResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateActivityPriorityHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityPriorityValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateActivityPriorityHandler(ApplicationDbContext context, ILogger<UpdateActivityPriorityHandler> logger, IMapper mapper, IActivityPriorityValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateActivityPriorityResult> Handle(UpdateActivityPriority request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateActivityPriority), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityPriority>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateActivityPriority>(request), cancellationToken);



        var entry = exist with
        {
            
            ArabicDescription=request.ArabicDescription,    
             Code=request.Code,
         
             Description=request.Description,   
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "",
             
             
             

            //Date = request.Date,
            //Summary = request.Summary,
            //TemperatureC = request.TemperatureC,

        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<ActivityPriorityUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateActivityPriorityResult>(entry);
    }
}
