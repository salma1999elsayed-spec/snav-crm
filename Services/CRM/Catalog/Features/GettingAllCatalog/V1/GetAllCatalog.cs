using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Catalog.Features.GettingAllCatalog.V1;
using Microsoft.EntityFrameworkCore;

public record GetAllCatalog(bool? ActiveOnly) : IQuery<System.Collections.Generic.List<CatalogResult>>;

public class GetAllCatalogHandler : IQueryHandler<GetAllCatalog, System.Collections.Generic.List<CatalogResult>>
{
    private readonly ApplicationDbContext _context;
    public GetAllCatalogHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CatalogResult>> Handle(GetAllCatalog request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Catalog>().AsQueryable();
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        return await query
            // Display priority first (SortOrder), then by name.
            .OrderBy(x => x.SortOrder).ThenBy(x => x.Name)
            .Select(x => new CatalogResult(x.Id, x.Name, x.Description, x.IsActive, x.Categories.Count, x.SortOrder, x.EffectiveStartDate, x.EffectiveEndDate))
            .ToListAsync(cancellationToken);
    }
}
