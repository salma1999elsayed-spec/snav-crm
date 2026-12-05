using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Queue.Features.CreatingQueue.V1;
using CRM.Models;

public record CreateQueue(string Name, string? Description, bool IsActive) : ICommand<QueueResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
    /// <summary>Comma-separated record types: "lead", "case", "order".</summary>
    public string? SupportedObjects { get; init; }
}

public record QueueCreatedDomainEvent(Guid Id, string Name, string? Description, bool IsActive) : IDomainEvent;

public class CreateQueueValidator : AbstractValidator<CreateQueue>
{
    public CreateQueueValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
    }
}

public class CreateQueueHandler : ICommandHandler<CreateQueue, QueueResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateQueueHandler> _logger;
    private readonly IMapper _mapper;
    public CreateQueueHandler(ApplicationDbContext context, ILogger<CreateQueueHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QueueResult> Handle(CreateQueue request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateQueue), request);
        Guard.Against.Null(request, nameof(request));

        var name = request.Name.Trim();
        var taken = await _context.Set<CRM.Models.Queue>()
            .AnyAsync(x => x.Name.ToLower() == name.ToLower(), cancellationToken);
        if (taken)
            throw new BuildingBlocks.Exceptions.ConflictException($"A queue named \"{name}\" already exists.");

        var newEntity = new CRM.Models.Queue(name, request.Description, request.IsActive)
        {
            Id = request.Id,
            SupportedObjects = request.SupportedObjects,
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<QueueCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<QueueResult>(entry);
    }
}