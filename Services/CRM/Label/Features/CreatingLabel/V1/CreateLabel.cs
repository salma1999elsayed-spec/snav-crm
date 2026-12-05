using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Label.Features.CreatingLabel.V1;
using CRM.Models;

public record CreateLabel(string Name, string? Color, bool IsActive) : ICommand<LabelResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record LabelCreatedDomainEvent(Guid Id, string Name, string? Color, bool IsActive) : IDomainEvent;

public class CreateLabelValidator : AbstractValidator<CreateLabel>
{
    public CreateLabelValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
    }
}

public class CreateLabelHandler : ICommandHandler<CreateLabel, LabelResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateLabelHandler> _logger;
    private readonly IMapper _mapper;
    public CreateLabelHandler(ApplicationDbContext context, ILogger<CreateLabelHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<LabelResult> Handle(CreateLabel request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateLabel), request);
        Guard.Against.Null(request, nameof(request));

        var newEntity = new CRM.Models.Label(request.Name, request.Color, request.IsActive) { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<LabelCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LabelResult>(entry);
    }
}