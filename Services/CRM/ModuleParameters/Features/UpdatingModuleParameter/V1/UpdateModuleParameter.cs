using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using BuildingBlocks.Web;
using CRM.ModuleParameters.Models;
using CRM.Data;

namespace CRM.ModuleParameters.Features.UpdatingModuleParameter.V1;

public record UpdateModuleParameter(
    Guid? Id,
    string? Name,
    string? Value,
    string? Description,
    ValueTypeModel? ValueType
) : ICommand<ModuleParameterResult>, IInternalCommand;

public record ModuleParameterUpdatedDomainEvent: ModuleParameterResult, IDomainEvent;
public class UpdateModuleParameterValidator : AbstractValidator<UpdateModuleParameter>
{
    public UpdateModuleParameterValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} is required");
        RuleFor(x => x.Name).NotEmpty().WithMessage("{PropertyName} is required");
        RuleFor(x => x.Value).NotEmpty().WithMessage("{PropertyName} is required");
        RuleFor(x => x.Description).NotEmpty().WithMessage("{PropertyName} is required");
        RuleFor(x => x.ValueType).NotEmpty().WithMessage("{PropertyName} is required");
    }
}

public class UpdateModuleParameterHandler : ICommandHandler<UpdateModuleParameter, ModuleParameterResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateModuleParameterHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IModuleParameterValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateModuleParameterHandler(ApplicationDbContext context, ILogger<UpdateModuleParameterHandler> logger, IMapper mapper, IModuleParameterValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }
    public async Task<ModuleParameterResult> Handle(UpdateModuleParameter request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateModuleParameter), request);
        Guard.Against.Null(request, nameof(request));

        var recordFromDb = await _validations.UpdateValidation(request, cancellationToken);      

        var entry = recordFromDb with
        {
            Name = request.Name,
            Value = request.Value,
            Description = request.Description,
            ValueType = request.ValueType,
        };

        _context.Entry(recordFromDb).CurrentValues.SetValues(entry);

        var _event = _mapper.Map<ModuleParameterUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<ModuleParameterResult>(entry);
    }
}
