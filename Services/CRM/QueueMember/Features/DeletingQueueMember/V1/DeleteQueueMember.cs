using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.QueueMember.Features.DeletingQueueMember.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteQueueMember(Guid Id) : ICommand<bool>;

public class DeleteQueueMemberHandler : ICommandHandler<DeleteQueueMember, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteQueueMemberHandler> _logger;
    public DeleteQueueMemberHandler(ApplicationDbContext context, ILogger<DeleteQueueMemberHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteQueueMember request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.QueueMember>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.QueueMember>().Remove(entry);
        return true;
    }
}