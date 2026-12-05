using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Queue.Features.DeletingQueue.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteQueue(Guid Id) : ICommand<bool>;

public class DeleteQueueHandler : ICommandHandler<DeleteQueue, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteQueueHandler> _logger;
    public DeleteQueueHandler(ApplicationDbContext context, ILogger<DeleteQueueHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteQueue request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Queue>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        // A queue that still owns records or receives them from a rule is deactivated, not deleted,
        // so nothing is left pointing at a queue that no longer exists.
        if (await _context.Set<Lead>().AnyAsync(x => x.QueueId == request.Id, cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("This queue still owns leads. Move them or deactivate the queue instead.");
        if (await _context.Set<CRM.Models.Case>().AnyAsync(x => x.QueueId == request.Id, cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Cases still wait in this queue. Move them to another queue or deactivate the queue instead.");
        if (await _context.Set<CRM.Models.AssignmentRule>().AnyAsync(x => x.TargetQueueId == request.Id, cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("An assignment rule sends records to this queue. Change the rule or deactivate the queue instead.");

        var members = await _context.Set<CRM.Models.QueueMember>().Where(x => x.QueueId == request.Id).ToListAsync(cancellationToken);
        _context.Set<CRM.Models.QueueMember>().RemoveRange(members);
        _context.Set<CRM.Models.Queue>().Remove(entry);
        return true;
    }
}