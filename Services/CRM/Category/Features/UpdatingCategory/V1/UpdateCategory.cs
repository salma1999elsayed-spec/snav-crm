using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Category.Features.UpdatingCategory.V1;

/// <summary>An unset SortOrder keeps the stored one.</summary>
public record UpdateCategory(Guid Id, string Name, string? Description, Guid CatalogId, Guid? ParentCategoryId, bool? IsActive, int? SortOrder = null)
    : ICommand<CategoryResult>, IInternalCommand;

public class UpdateCategoryValidator : AbstractValidator<UpdateCategory>
{
    public UpdateCategoryValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.CatalogId).NotEmpty().WithMessage("A category must belong to a catalog.");
        RuleFor(x => x.SortOrder).GreaterThanOrEqualTo(0).When(x => x.SortOrder.HasValue)
            .WithMessage("The sort order is a whole number, 0 or more.");
    }
}

public class UpdateCategoryHandler : ICommandHandler<UpdateCategory, CategoryResult>
{
    private readonly ApplicationDbContext _context;
    public UpdateCategoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<CategoryResult> Handle(UpdateCategory request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Category>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        if (request.CatalogId == Guid.Empty)
            throw new BuildingBlocks.Exceptions.ValidationException("A category must belong to a catalog.");

        // Moving a category to another catalog would strand its subcategories in the old one.
        if (request.CatalogId != exist.CatalogId &&
            await _context.Set<CRM.Models.Category>().AnyAsync(x => x.ParentCategoryId == request.Id, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException("A category with subcategories cannot move to another catalog. Move its subcategories first.");

        var name = request.Name.Trim();
        await CategoryRules.EnsureCatalogExistsAsync(_context, request.CatalogId, cancellationToken);
        await CategoryRules.EnsureParentIsValidAsync(_context, request.CatalogId, request.ParentCategoryId, request.Id, cancellationToken);
        await CategoryRules.EnsureNameIsFreeAsync(_context, request.CatalogId, request.ParentCategoryId, name, request.Id, cancellationToken);

        var isActive = request.IsActive ?? exist.IsActive;
        // Deactivating it would leave active subcategories under an inactive one.
        if (exist.IsActive && !isActive)
            await CategoryRules.EnsureCategoryCanDeactivateAsync(_context, exist.Id, cancellationToken);
        // Active only in an active catalog, under an active parent.
        if (isActive)
            await CategoryRules.EnsureActiveAncestorsAsync(_context, request.CatalogId, request.ParentCategoryId, cancellationToken);

        exist.Name = name;
        exist.Description = request.Description;
        exist.CatalogId = request.CatalogId;
        exist.ParentCategoryId = request.ParentCategoryId;
        exist.IsActive = isActive;
        exist.SortOrder = request.SortOrder ?? exist.SortOrder;

        var catalogName = await _context.Set<CRM.Models.Catalog>().Where(x => x.Id == request.CatalogId)
            .Select(x => x.Name).FirstOrDefaultAsync(cancellationToken);
        var parentName = request.ParentCategoryId is null ? null : await _context.Set<CRM.Models.Category>()
            .Where(x => x.Id == request.ParentCategoryId).Select(x => x.Name).FirstOrDefaultAsync(cancellationToken);
        var productCount = await _context.Set<CRM.Models.ProductCategory>().CountAsync(x => x.CategoryId == request.Id, cancellationToken);
        var subCount = await _context.Set<CRM.Models.Category>().CountAsync(x => x.ParentCategoryId == request.Id, cancellationToken);
        return new CategoryResult(exist.Id, exist.Name, exist.Description, exist.CatalogId, catalogName,
            exist.ParentCategoryId, parentName, exist.IsActive, productCount, subCount, exist.SortOrder);
    }
}
