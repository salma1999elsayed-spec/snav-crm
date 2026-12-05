using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.OpportunityType.Features.CreatingOpportunityType.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateOpportunityType(string? Code,
 string Description,
  string? ArabicDescription
  
  
    ) : ICommand<CreateOpportunityTypeResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateOpportunityTypeResult(Guid Id,
    string? Code,
     string Description,
  string? ArabicDescription
  
  
    );


public record OpportunityTypeCreatedDomainEvent(Guid Id, string? Code,
     string Description,
  string? ArabicDescription
  
  ) : IDomainEvent;

public class CreateOpportunityTypeValidator : AbstractValidator<CreateOpportunityType>
{
    public CreateOpportunityTypeValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10);
        ////RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.Description).MinimumLength(3).MaximumLength(10);
        //RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(10);
        //RuleFor()
    }
}

public class CreateOpportunityTypeHandler : ICommandHandler<CreateOpportunityType, CreateOpportunityTypeResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOpportunityTypeHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityTypeValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateOpportunityTypeHandler(ApplicationDbContext context, ILogger<CreateOpportunityTypeHandler> logger, IMapper mapper, IOpportunityTypeValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateOpportunityTypeResult> Handle(CreateOpportunityType request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOpportunityType), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<OpportunityType>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("OpportunityType Id already exists!");
            throw new Exceptions.OpportunityTypeAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<OpportunityType>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<OpportunityTypeCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateOpportunityTypeResult>(dataa);
    }
}
