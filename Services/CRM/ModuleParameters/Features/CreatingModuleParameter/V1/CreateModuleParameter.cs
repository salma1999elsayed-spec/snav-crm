using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using BuildingBlocks.Web;
using CRM.ModuleParameters.Models;
using CRM.Data;

namespace CRM.ModuleParameters.Features.CreatingModuleParameter.V1;

public record CreateModuleParameter(
    string? Name,
    string? Value,
    string? Description,
    ValueTypeModel? ValueType
) : ICommand<ModuleParameterResult>, IInternalCommand
{
     public Guid Id { get; init; } = Guid.NewGuid();
}

public record ModuleParameterCreatedDomainEvent: ModuleParameterResult, IDomainEvent;

public class CreateModuleParameterValidator : AbstractValidator<CreateModuleParameter>
{
    public CreateModuleParameterValidator()
    {       
        RuleFor(x => x.Name).NotEmpty().WithMessage("{PropertyName} is required");                       
        RuleFor(x => x.Value).NotEmpty().WithMessage("{PropertyName} is required");                       
        RuleFor(x => x.Description).NotEmpty().WithMessage("{PropertyName} is required");                       
        RuleFor(x => x.ValueType).NotEmpty().WithMessage("{PropertyName} is required");                       
    }
}

public class CreateModuleParameterHandler : ICommandHandler<CreateModuleParameter, ModuleParameterResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateModuleParameterHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IModuleParameterValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _settings;

    public CreateModuleParameterHandler(ApplicationDbContext context, ILogger<CreateModuleParameterHandler> logger, IMapper mapper, IModuleParameterValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _settings = settings;
    }

    public async Task<ModuleParameterResult> Handle(CreateModuleParameter request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateModuleParameter), request);

        // Guard against null request
        Guard.Against.Null(request, nameof(request));

        await _validations.CreateValidation(request, cancellationToken);

        var newEntry = _mapper.Map<ModuleParameter>(request);

        var entry = await _context.AddAsync(newEntry, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);

        var _event = _mapper.Map<ModuleParameterCreatedDomainEvent>(newEntry);
        newEntry.AddDomainEvent(_event);

        return _mapper.Map<ModuleParameterResult>(newEntry);
    }
}
