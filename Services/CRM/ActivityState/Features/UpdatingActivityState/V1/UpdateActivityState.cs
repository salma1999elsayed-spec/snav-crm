using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.ActivityState.Features.UpdatingActivityState.V1;
using CRM.Models;
using CRM.ActivityStates;
using BuildingBlocks.Web;

public record UpdateActivityState(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  
  ) : ICommand<UpdateActivityStateResult>, IInternalCommand;

public record UpdateActivityStateResult(Guid Id, string? Code, string Description, string? ArabicDescription  );


public record ActivityStateUpdatedDomainEvent(Guid Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateActivityStateValidator : AbstractValidator<UpdateActivityState>
{
    public UpdateActivityStateValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateActivityStateHandler : ICommandHandler<UpdateActivityState, UpdateActivityStateResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateActivityStateHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IActivityStateValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateActivityStateHandler(ApplicationDbContext context, ILogger<UpdateActivityStateHandler> logger, IMapper mapper, IActivityStateValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateActivityStateResult> Handle(UpdateActivityState request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateActivityState), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<ActivityState>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateActivityState>(request), cancellationToken);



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


        var _event = _mapper.Map<ActivityStateUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateActivityStateResult>(entry);
    }
}
