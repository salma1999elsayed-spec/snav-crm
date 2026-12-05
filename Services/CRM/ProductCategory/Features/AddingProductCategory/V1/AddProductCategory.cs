using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.ProductCategory.Features.AddingProductCategory.V1;

/// <summary>"Add to Category": places a product in a category.</summary>
public record AddProductCategory(Guid ProductId, Guid CategoryId) : ICommand<ProductCategoryResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public class AddProductCategoryValidator : AbstractValidator<AddProductCategory>
{
    public AddProductCategoryValidator()
    {
        RuleFor(x => x.ProductId).NotEmpty();
        RuleFor(x => x.CategoryId).NotEmpty();
    }
}

public class AddProductCategoryHandler : ICommandHandler<AddProductCategory, ProductCategoryResult>
{
    private readonly ApplicationDbContext _context;
    public AddProductCategoryHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<ProductCategoryResult> Handle(AddProductCategory request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));

        var productName = await _context.Set<CRM.Models.Product>().Where(x => x.Id == request.ProductId)
            .Select(x => x.Name).FirstOrDefaultAsync(cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.ValidationException("The selected product does not exist.");
        var category = await _context.Set<CRM.Models.Category>().Where(x => x.Id == request.CategoryId)
            .Select(x => new { x.Name, x.CatalogId, CatalogName = x.Catalog != null ? x.Catalog.Name : null })
            .FirstOrDefaultAsync(cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.ValidationException("The selected category does not exist.");

        if (await _context.Set<CRM.Models.ProductCategory>().AnyAsync(x =>
                x.ProductId == request.ProductId && x.CategoryId == request.CategoryId, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException($"{productName} is already in {category.Name}.");

        var entry = new CRM.Models.ProductCategory(request.ProductId, request.CategoryId) { Id = request.Id };
        await _context.AddAsync(entry, cancellationToken);
        return new ProductCategoryResult(entry.Id, entry.ProductId, productName, entry.CategoryId, category.Name,
            category.CatalogId, category.CatalogName);
    }
}
