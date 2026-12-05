using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.OpportunityStage.Features.UpdatingOpportunityStage.V1;
using CRM.Models;
using CRM.OpportunityStages;
using BuildingBlocks.Web;

public record UpdateOpportunityStage(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  
  ) : ICommand<UpdateOpportunityStageResult>, IInternalCommand;

public record UpdateOpportunityStageResult(string Id, string? Code, string Description, string? ArabicDescription  );


public record OpportunityStageUpdatedDomainEvent(string Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateOpportunityStageValidator : AbstractValidator<UpdateOpportunityStage>
{
    public UpdateOpportunityStageValidator()
    {
        // As on create: a code the create took must not stop the record being edited.
        RuleFor(x => x.Code).MaximumLength(25);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateOpportunityStageHandler : ICommandHandler<UpdateOpportunityStage, UpdateOpportunityStageResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateOpportunityStageHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityStageValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateOpportunityStageHandler(ApplicationDbContext context, ILogger<UpdateOpportunityStageHandler> logger, IMapper mapper, IOpportunityStageValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateOpportunityStageResult> Handle(UpdateOpportunityStage request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateOpportunityStage), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<OpportunityStage>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateOpportunityStage>(request), cancellationToken);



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


        var _event = _mapper.Map<OpportunityStageUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateOpportunityStageResult>(entry);
    }
}
