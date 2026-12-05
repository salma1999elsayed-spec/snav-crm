// CRM/Case/Features/UpdatingCase/V1/UpdateCase.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.Case.Features.UpdatingCase.V1;
using CRM.Models;

public record UpdateCase(Guid Id, string Subject, string? Description, string Priority, string Status, string? Origin, string? OwnerId)
    : ICommand<CaseResult>, IInternalCommand
{
    /// <summary>Null keeps the case's queue; "" (or the empty Guid) takes it out of its queue; an id moves it there.</summary>
    public string? QueueId { get; init; }
}
public record CaseUpdatedDomainEvent(Guid Id, string Subject, string? Description, string Priority, string Status, string? Origin,
    Guid? AccountId, Guid? ContactId, string? OwnerId) : IDomainEvent;

public class UpdateCaseValidator : AbstractValidator<UpdateCase>
{
    public UpdateCaseValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Subject).NotEmpty().MaximumLength(200);
    }
}

public class UpdateCaseHandler : ICommandHandler<UpdateCase, CaseResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateCaseHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateCaseHandler(ApplicationDbContext context, ILogger<UpdateCaseHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CaseResult> Handle(UpdateCase request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Case>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var queueId = exist.QueueId;
        if (request.QueueId is not null)
        {
            queueId = Guid.TryParse(request.QueueId, out var asked) && asked != Guid.Empty ? asked : null;
            if (queueId is { } moved && moved != exist.QueueId)
                await CRM.Case.CaseQueue.CheckAsync(_context, moved, cancellationToken);
        }

        var entry = exist with
        {
            QueueId = queueId,
            Subject = request.Subject,
            Description = request.Description,
            Priority = request.Priority,
            Status = request.Status,
            Origin = request.Origin,
            OwnerId = request.OwnerId
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<CaseUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<CaseResult>(entry);
    }
}