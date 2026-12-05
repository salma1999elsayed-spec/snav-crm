using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Queue.Features.UpdatingQueue.V1;

/// <summary>Renames a queue, changes what it owns, or turns it on or off.</summary>
public record UpdateQueue(Guid Id, string Name, string? Description, bool IsActive) : ICommand<QueueResult>, IInternalCommand
{
    /// <summary>Comma-separated record types: "lead", "case", "order".</summary>
    public string? SupportedObjects { get; init; }
}

public class UpdateQueueValidator : AbstractValidator<UpdateQueue>
{
    public UpdateQueueValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
    }
}

public class UpdateQueueHandler : ICommandHandler<UpdateQueue, QueueResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public UpdateQueueHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QueueResult> Handle(UpdateQueue request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var queue = await _context.Set<CRM.Models.Queue>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (queue is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var name = request.Name.Trim();
        var taken = await _context.Set<CRM.Models.Queue>()
            .AnyAsync(x => x.Id != request.Id && x.Name.ToLower() == name.ToLower(), cancellationToken);
        if (taken)
            throw new BuildingBlocks.Exceptions.ConflictException($"A queue named \"{name}\" already exists.");

        queue.Name = name;
        queue.Description = request.Description;
        queue.IsActive = request.IsActive;
        queue.SupportedObjects = request.SupportedObjects;
        await _context.SaveChangesAsync(cancellationToken);
        return _mapper.Map<QueueResult>(queue);
    }
}
