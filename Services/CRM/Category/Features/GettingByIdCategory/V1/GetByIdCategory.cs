using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Category.Features.GettingByIdCategory.V1
{
    using Microsoft.EntityFrameworkCore;

    public record GetByIdCategory(Guid Id) : IQuery<CategoryResult>;

    public class GetByIdCategoryHandler : IQueryHandler<GetByIdCategory, CategoryResult>
    {
        private readonly ApplicationDbContext _context;
        public GetByIdCategoryHandler(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<CategoryResult> Handle(GetByIdCategory request, CancellationToken cancellationToken)
        {
            Guard.Against.Null(request, nameof(request));
            if (request.Id == Guid.Empty)
                throw new BuildingBlocks.Exceptions.ValidationException("Id is required !");

            var entry = await _context.Set<CRM.Models.Category>()
                .Where(x => x.Id == request.Id)
                .Select(CategoryResult.Projection)
                .FirstOrDefaultAsync(cancellationToken);
            return entry ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        }
    }
}
