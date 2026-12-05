using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Category.Features.GettingAllCategory.V1;
using Microsoft.EntityFrameworkCore;

/// <summary>Every category, or only one catalog's when <paramref name="CatalogId"/> is given.</summary>
public record GetAllCategory(Guid? CatalogId = null, bool? ActiveOnly = null) : IQuery<System.Collections.Generic.List<CategoryResult>>;

public class GetAllCategoryHandler : IQueryHandler<GetAllCategory, System.Collections.Generic.List<CategoryResult>>
{
    private readonly ApplicationDbContext _context;
    public GetAllCategoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CategoryResult>> Handle(GetAllCategory request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Category>().AsQueryable();
        if (request.CatalogId is Guid catalogId)
            query = query.Where(x => x.CatalogId == catalogId);
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        // Display priority first (SortOrder), then by name.
        return await query.OrderBy(x => x.SortOrder).ThenBy(x => x.Name).Select(CategoryResult.Projection).ToListAsync(cancellationToken);
    }
}
