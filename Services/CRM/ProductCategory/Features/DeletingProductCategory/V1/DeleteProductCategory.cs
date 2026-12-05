using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ProductCategory.Features.DeletingProductCategory.V1;
using Microsoft.EntityFrameworkCore;

/// <summary>Takes a product out of a category. Neither the product nor the category is touched.</summary>
public record DeleteProductCategory(Guid Id) : ICommand<bool>;

public class DeleteProductCategoryHandler : ICommandHandler<DeleteProductCategory, bool>
{
    private readonly ApplicationDbContext _context;
    public DeleteProductCategoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteProductCategory request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.ProductCategory>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.ProductCategory>().Remove(entry);
        return true;
    }
}
