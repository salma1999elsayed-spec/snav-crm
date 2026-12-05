using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ProductCategory.Features.GettingAllProductCategory.V1;
using Microsoft.EntityFrameworkCore;

/// <summary>A product's categories (ProductId), a category's products (CategoryId), or every link.</summary>
public record GetAllProductCategory(Guid? ProductId = null, Guid? CategoryId = null)
    : IQuery<System.Collections.Generic.List<ProductCategoryResult>>;

public class GetAllProductCategoryHandler : IQueryHandler<GetAllProductCategory, System.Collections.Generic.List<ProductCategoryResult>>
{
    private readonly ApplicationDbContext _context;
    public GetAllProductCategoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<ProductCategoryResult>> Handle(GetAllProductCategory request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.ProductCategory>().AsQueryable();
        if (request.ProductId is Guid productId)
            query = query.Where(x => x.ProductId == productId);
        if (request.CategoryId is Guid categoryId)
            query = query.Where(x => x.CategoryId == categoryId);

        return await query
            .Select(x => new ProductCategoryResult(
                x.Id, x.ProductId, x.Product != null ? x.Product.Name : null,
                x.CategoryId, x.Category != null ? x.Category.Name : null,
                x.Category != null ? (Guid?)x.Category.CatalogId : null,
                x.Category != null && x.Category.Catalog != null ? x.Category.Catalog.Name : null))
            .ToListAsync(cancellationToken);
    }
}
