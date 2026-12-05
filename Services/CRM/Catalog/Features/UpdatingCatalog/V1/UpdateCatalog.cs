using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Category;
namespace CRM.Catalog.Features.UpdatingCatalog.V1;

/// <summary>An unset SortOrder or effective date keeps the stored one; ClearEffectiveDates empties both.</summary>
public record UpdateCatalog(Guid Id, string Name, string? Description, bool? IsActive,
    int? SortOrder = null, DateTime? EffectiveStartDate = null, DateTime? EffectiveEndDate = null, bool ClearEffectiveDates = false)
    : ICommand<CatalogResult>, IInternalCommand;

public class UpdateCatalogValidator : AbstractValidator<UpdateCatalog>
{
    public UpdateCatalogValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.SortOrder).GreaterThanOrEqualTo(0).When(x => x.SortOrder.HasValue)
            .WithMessage("The sort order is a whole number, 0 or more.");
        RuleFor(x => x.EffectiveEndDate).GreaterThanOrEqualTo(x => x.EffectiveStartDate!.Value)
            .When(x => x.EffectiveStartDate.HasValue && x.EffectiveEndDate.HasValue)
            .WithMessage("The effective end date cannot be before its start date.");
    }
}

public class UpdateCatalogHandler : ICommandHandler<UpdateCatalog, CatalogResult>
{
    private readonly ApplicationDbContext _context;
    public UpdateCatalogHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<CatalogResult> Handle(UpdateCatalog request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Catalog>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var name = request.Name.Trim();
        if (await _context.Set<CRM.Models.Catalog>().AnyAsync(x => x.Id != request.Id && x.Name == name, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException($"A catalog named \"{name}\" already exists.");

        var isActive = request.IsActive ?? exist.IsActive;
        if (exist.IsActive && !isActive)
            await CategoryRules.EnsureCatalogCanDeactivateAsync(_context, exist.Id, cancellationToken);

        var start = request.ClearEffectiveDates ? null : (request.EffectiveStartDate?.Date ?? exist.EffectiveStartDate);
        var end = request.ClearEffectiveDates ? null : (request.EffectiveEndDate?.Date ?? exist.EffectiveEndDate);
        if (start.HasValue && end.HasValue && end < start)
            throw new BuildingBlocks.Exceptions.ValidationException("The effective end date cannot be before its start date.");

        exist.Name = name;
        exist.Description = request.Description;
        exist.IsActive = isActive;
        exist.SortOrder = request.SortOrder ?? exist.SortOrder;
        exist.EffectiveStartDate = start;
        exist.EffectiveEndDate = end;

        var categoryCount = await _context.Set<CRM.Models.Category>().CountAsync(x => x.CatalogId == request.Id, cancellationToken);
        return new CatalogResult(exist.Id, exist.Name, exist.Description, exist.IsActive, categoryCount,
            exist.SortOrder, exist.EffectiveStartDate, exist.EffectiveEndDate);
    }
}
