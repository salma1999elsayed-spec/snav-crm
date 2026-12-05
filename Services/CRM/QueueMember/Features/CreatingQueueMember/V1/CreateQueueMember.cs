using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.QueueMember.Features.CreatingQueueMember.V1;
using CRM.Models;

public record CreateQueueMember(Guid QueueId, string UserId) : ICommand<QueueMemberResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record QueueMemberCreatedDomainEvent(Guid Id, Guid QueueId, string UserId) : IDomainEvent;

public class CreateQueueMemberValidator : AbstractValidator<CreateQueueMember>
{
    public CreateQueueMemberValidator()
    {
        RuleFor(x => x.QueueId).NotEmpty();
        RuleFor(x => x.UserId).NotEmpty();
    }
}

public class CreateQueueMemberHandler : ICommandHandler<CreateQueueMember, QueueMemberResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateQueueMemberHandler> _logger;
    private readonly IMapper _mapper;
    public CreateQueueMemberHandler(ApplicationDbContext context, ILogger<CreateQueueMemberHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QueueMemberResult> Handle(CreateQueueMember request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateQueueMember), request);
        Guard.Against.Null(request, nameof(request));

        var queueExists = await _context.Set<CRM.Models.Queue>().AnyAsync(x => x.Id == request.QueueId, cancellationToken);
        if (!queueExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Queue with this Id ({request.QueueId})");

        var duplicate = await _context.Set<CRM.Models.QueueMember>()
            .AnyAsync(x => x.QueueId == request.QueueId && x.UserId == request.UserId, cancellationToken);
        if (duplicate)
            throw new Exceptions.QueueMemberAlreadyExistsException();

        var newEntity = new CRM.Models.QueueMember(request.QueueId, request.UserId) { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<QueueMemberCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<QueueMemberResult>(entry);
    }
}