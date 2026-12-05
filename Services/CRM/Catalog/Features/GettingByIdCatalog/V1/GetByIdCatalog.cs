using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Catalog.Features.GettingByIdCatalog.V1
{
    using Microsoft.EntityFrameworkCore;

    public record GetByIdCatalog(Guid Id) : IQuery<CatalogResult>;

    public class GetByIdCatalogHandler : IQueryHandler<GetByIdCatalog, CatalogResult>
    {
        private readonly ApplicationDbContext _context;
        public GetByIdCatalogHandler(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<CatalogResult> Handle(GetByIdCatalog request, CancellationToken cancellationToken)
        {
            Guard.Against.Null(request, nameof(request));
            if (request.Id == Guid.Empty)
                throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");

            var entry = await _context.Set<CRM.Models.Catalog>()
                .Where(x => x.Id == request.Id)
                .Select(x => new CatalogResult(x.Id, x.Name, x.Description, x.IsActive, x.Categories.Count, x.SortOrder, x.EffectiveStartDate, x.EffectiveEndDate))
                .FirstOrDefaultAsync(cancellationToken);
            return entry ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        }
    }
}
