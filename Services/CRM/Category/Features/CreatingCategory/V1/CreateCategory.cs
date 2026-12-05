using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Category.Features.CreatingCategory.V1;

public record CreateCategory(string Name, string? Description, Guid CatalogId, Guid? ParentCategoryId, bool IsActive, int? SortOrder = null)
    : ICommand<CategoryResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public class CreateCategoryValidator : AbstractValidator<CreateCategory>
{
    public CreateCategoryValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.CatalogId).NotEmpty().WithMessage("A category must belong to a catalog.");
        RuleFor(x => x.SortOrder).GreaterThanOrEqualTo(0).When(x => x.SortOrder.HasValue)
            .WithMessage("The sort order is a whole number, 0 or more.");
    }
}

public class CreateCategoryHandler : ICommandHandler<CreateCategory, CategoryResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCategoryHandler> _logger;
    public CreateCategoryHandler(ApplicationDbContext context, ILogger<CreateCategoryHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<CategoryResult> Handle(CreateCategory request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCategory), request);
        Guard.Against.Null(request, nameof(request));
        if (request.CatalogId == Guid.Empty)
            throw new BuildingBlocks.Exceptions.ValidationException("A category must belong to a catalog.");
        var name = request.Name.Trim();

        await CategoryRules.EnsureCatalogExistsAsync(_context, request.CatalogId, cancellationToken);
        await CategoryRules.EnsureParentIsValidAsync(_context, request.CatalogId, request.ParentCategoryId, null, cancellationToken);
        await CategoryRules.EnsureNameIsFreeAsync(_context, request.CatalogId, request.ParentCategoryId, name, null, cancellationToken);
        if (request.IsActive)
            await CategoryRules.EnsureActiveAncestorsAsync(_context, request.CatalogId, request.ParentCategoryId, cancellationToken);

        var entry = new CRM.Models.Category(name, request.Description, request.CatalogId, request.ParentCategoryId, request.IsActive)
        { Id = request.Id, SortOrder = request.SortOrder ?? 0 };
        await _context.AddAsync(entry, cancellationToken);

        var catalogName = await _context.Set<CRM.Models.Catalog>().Where(x => x.Id == request.CatalogId)
            .Select(x => x.Name).FirstOrDefaultAsync(cancellationToken);
        var parentName = request.ParentCategoryId is null ? null : await _context.Set<CRM.Models.Category>()
            .Where(x => x.Id == request.ParentCategoryId).Select(x => x.Name).FirstOrDefaultAsync(cancellationToken);
        return new CategoryResult(entry.Id, entry.Name, entry.Description, entry.CatalogId, catalogName,
            entry.ParentCategoryId, parentName, entry.IsActive, 0, 0, entry.SortOrder);
    }
}
