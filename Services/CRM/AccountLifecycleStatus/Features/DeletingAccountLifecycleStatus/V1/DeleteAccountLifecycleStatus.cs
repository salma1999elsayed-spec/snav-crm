using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AccountLifecycleStatus.Features.DeletingAccountLifecycleStatus.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteAccountLifecycleStatus(Guid Id) : ICommand<bool>;

public class DeleteAccountLifecycleStatusHandler : ICommandHandler<DeleteAccountLifecycleStatus, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteAccountLifecycleStatusHandler> _logger;
    public DeleteAccountLifecycleStatusHandler(ApplicationDbContext context, ILogger<DeleteAccountLifecycleStatusHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<bool> Handle(DeleteAccountLifecycleStatus request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.AccountLifecycleStatus>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.AccountLifecycleStatus>().Remove(entry);
        return true;
    }
}