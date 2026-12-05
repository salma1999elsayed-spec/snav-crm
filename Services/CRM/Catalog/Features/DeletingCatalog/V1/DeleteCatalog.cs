using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Catalog.Features.DeletingCatalog.V1;
using Microsoft.EntityFrameworkCore;

public record DeleteCatalog(Guid Id) : ICommand<bool>;

public class DeleteCatalogHandler : ICommandHandler<DeleteCatalog, bool>
{
    private readonly ApplicationDbContext _context;
    public DeleteCatalogHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteCatalog request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Catalog>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var categories = await _context.Set<CRM.Models.Category>().CountAsync(x => x.CatalogId == request.Id, cancellationToken);
        if (categories > 0)
            throw new BuildingBlocks.Exceptions.ConflictException(
                $"This catalog still has {categories} categor{(categories == 1 ? "y" : "ies")}. Delete or move them first.");

        _context.Set<CRM.Models.Catalog>().Remove(entry);
        return true;
    }
}
