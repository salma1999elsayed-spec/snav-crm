using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Category.Features.DeletingCategory.V1;
using Microsoft.EntityFrameworkCore;

/// <summary>
/// Deletes an empty category: one with subcategories or products in it is refused (409), so no
/// subcategory is orphaned and no product silently leaves it. Take them out first.
/// </summary>
public record DeleteCategory(Guid Id) : ICommand<bool>;

public class DeleteCategoryHandler : ICommandHandler<DeleteCategory, bool>
{
    private readonly ApplicationDbContext _context;
    public DeleteCategoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteCategory request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Category>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var children = await _context.Set<CRM.Models.Category>().CountAsync(x => x.ParentCategoryId == request.Id, cancellationToken);
        if (children > 0)
            throw new BuildingBlocks.Exceptions.ConflictException(
                $"This category has {children} subcategor{(children == 1 ? "y" : "ies")}. Delete or move them first.");

        var products = await _context.Set<CRM.Models.ProductCategory>().CountAsync(x => x.CategoryId == request.Id, cancellationToken);
        if (products > 0)
            throw new BuildingBlocks.Exceptions.ConflictException(
                $"This category has {products} product{(products == 1 ? "" : "s")} in it. Take {(products == 1 ? "it" : "them")} out of the category first.");

        _context.Set<CRM.Models.Category>().Remove(entry);
        return true;
    }
}
