using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityType.Features.UpdatingActivityType.V1;
using CRM.Models;
using CRM.ActivityTypes;
using BuildingBlocks.Web;

public record UpdateActivityType(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  ) : ICommand<UpdateActivityTypeResult>, IInternalCommand;

public record UpdateActivityTypeResult(Guid Id, string? Code, string Description, string? ArabicDescription  );


public record ActivityTypeUpdatedDomainEvent(Guid Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateActivityTypeValidator : AbstractValidator<UpdateActivityType>
{
    public UpdateActivityTypeValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateActivityTypeHandler : ICommandHandler<UpdateActivityType, UpdateActivityTypeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateActivityTypeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityTypeValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateActivityTypeHandler(ApplicationDbContext context, ILogger<UpdateActivityTypeHandler> logger, IMapper mapper, IActivityTypeValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateActivityTypeResult> Handle(UpdateActivityType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateActivityType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityType>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateActivityType>(request), cancellationToken);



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


        var _event = _mapper.Map<ActivityTypeUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateActivityTypeResult>(entry);
    }
}
