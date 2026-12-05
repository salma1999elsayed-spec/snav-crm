using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.OpportunityType.Features.UpdatingOpportunityType.V1;
using CRM.Models;
using CRM.OpportunityTypes;
using BuildingBlocks.Web;

public record UpdateOpportunityType(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  
  ) : ICommand<UpdateOpportunityTypeResult>, IInternalCommand;

public record UpdateOpportunityTypeResult(Guid Id, string? Code, string Description, string? ArabicDescription  );


public record OpportunityTypeUpdatedDomainEvent(Guid Id, string? Code, string Description, string? ArabicDescription  ) : IDomainEvent;
    
public class UpdateOpportunityTypeValidator : AbstractValidator<UpdateOpportunityType>
{
    public UpdateOpportunityTypeValidator()
    {
        RuleFor(x => x.Code).MaximumLength(10);
        RuleFor(x => x.Description).NotEmpty();
    }
}

public class UpdateOpportunityTypeHandler : ICommandHandler<UpdateOpportunityType, UpdateOpportunityTypeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateOpportunityTypeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityTypeValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateOpportunityTypeHandler(ApplicationDbContext context, ILogger<UpdateOpportunityTypeHandler> logger, IMapper mapper, IOpportunityTypeValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateOpportunityTypeResult> Handle(UpdateOpportunityType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateOpportunityType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<OpportunityType>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateOpportunityType>(request), cancellationToken);



        var entry = exist with
        {
            
            ArabicDescription=request.ArabicDescription,    
             Code=request.Code,
         
             Description=request.Description,   
             LastModified=DateTime.UtcNow,
             LastModifiedBy= _userProvider.GetCurrentUserId() ?? "",
             
             
             


        };
        _context.Entry(exist).CurrentValues.SetValues(entry);


        var _event = _mapper.Map<OpportunityTypeUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<UpdateOpportunityTypeResult>(entry);
    }
}
