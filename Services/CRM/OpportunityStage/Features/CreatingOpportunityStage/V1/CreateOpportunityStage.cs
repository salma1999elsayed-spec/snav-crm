using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;


namespace CRM.OpportunityStage.Features.CreatingOpportunityStage.V1;

using BuildingBlocks.Web;
using CRM.Models;

public record CreateOpportunityStage(string? Code,
 string Description,
  string? ArabicDescription
  
  
    ) : ICommand<CreateOpportunityStageResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CreateOpportunityStageResult(string Id,
    string? Code,
     string Description,
  string? ArabicDescription
  
  
    );


public record OpportunityStageCreatedDomainEvent(string Id, string? Code,
     string Description,
  string? ArabicDescription
  
  ) : IDomainEvent;

public class CreateOpportunityStageValidator : AbstractValidator<CreateOpportunityStage>
{
    public CreateOpportunityStageValidator()
    {
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(25);
        //RuleFor(x => x.Color).MinimumLength(3).MaximumLength(10);
        RuleFor(x => x.Description).MinimumLength(3).MaximumLength(100);
        RuleFor(x => x.ArabicDescription).MinimumLength(3).MaximumLength(100);
        //RuleFor()
    }
}

public class CreateOpportunityStageHandler : ICommandHandler<CreateOpportunityStage, CreateOpportunityStageResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOpportunityStageHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IOpportunityStageValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;

    public CreateOpportunityStageHandler(ApplicationDbContext context, ILogger<CreateOpportunityStageHandler> logger, IMapper mapper, IOpportunityStageValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<CreateOpportunityStageResult> Handle(CreateOpportunityStage request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOpportunityStage), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<OpportunityStage>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            //throw new BuildingBlocks.Exceptions.ServiceDomainException("OpportunityStage Id already exists!");
            throw new Exceptions.OpportunityStageAlreadyExistsException();
        }
        await _validations.AddValidation(request, cancellationToken);
       var dataa= _mapper.Map<OpportunityStage>(request);
       
        dataa.LastModified = DateTime.UtcNow;
        
        dataa.CreatedBy = _userProvider.GetCurrentUserId()??"0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<OpportunityStageCreatedDomainEvent>(dataa);
       
        dataa.AddDomainEvent(_event);

        return _mapper.Map<CreateOpportunityStageResult>(dataa);
    }
}
