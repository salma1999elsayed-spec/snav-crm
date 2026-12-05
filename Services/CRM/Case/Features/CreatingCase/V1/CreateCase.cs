// CRM/Case/Features/CreatingCase/V1/CreateCase.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Case.Features.CreatingCase.V1;
using CRM.Models;

public record CreateCase(string Subject, string? Description, string Priority, string Status, string? Origin,
    Guid? AccountId, Guid? ContactId, string? OwnerId) : ICommand<CaseResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
    /// <summary>The queue the case waits in (active, taking cases), or none.</summary>
    public Guid? QueueId { get; init; }
}
public record CaseCreatedDomainEvent(Guid Id, string Subject, string? Description, string Priority, string Status, string? Origin,
    Guid? AccountId, Guid? ContactId, string? OwnerId) : IDomainEvent;

public class CreateCaseValidator : AbstractValidator<CreateCase>
{
    public CreateCaseValidator()
    {
        RuleFor(x => x.Subject).NotEmpty().MaximumLength(200);
    }
}

public class CreateCaseHandler : ICommandHandler<CreateCase, CaseResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCaseHandler> _logger;
    private readonly IMapper _mapper;
    public CreateCaseHandler(ApplicationDbContext context, ILogger<CreateCaseHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CaseResult> Handle(CreateCase request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCase), request);
        Guard.Against.Null(request, nameof(request));

        var newEntity = new CRM.Models.Case(request.Subject, request.Description, request.Priority, request.Status, request.Origin,
            request.AccountId, request.ContactId, request.OwnerId)
        { Id = request.Id, QueueId = request.QueueId };
        if (request.QueueId is { } queueId)
            await CRM.Case.CaseQueue.CheckAsync(_context, queueId, cancellationToken);

        // SLA auto-calculation based on Priority
        newEntity.SlaDueDate = request.Priority switch
        {
            "High" => DateTime.UtcNow.AddHours(4),
            "Medium" => DateTime.UtcNow.AddHours(24),
            "Low" => DateTime.UtcNow.AddHours(72),
            _ => DateTime.UtcNow.AddHours(24)
        };

        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<CaseCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<CaseResult>(entry);
    }
}