using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Label.Features.DeletingLabel.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteLabel(Guid Id) : ICommand<bool>;

public class DeleteLabelHandler : ICommandHandler<DeleteLabel, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteLabelHandler> _logger;
    public DeleteLabelHandler(ApplicationDbContext context, ILogger<DeleteLabelHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteLabel request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Label>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.Label>().Remove(entry);
        return true;
    }
}