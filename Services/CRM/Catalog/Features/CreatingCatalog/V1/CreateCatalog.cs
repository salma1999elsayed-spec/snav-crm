using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Catalog.Features.CreatingCatalog.V1;

public record CreateCatalog(string Name, string? Description, bool IsActive,
    int? SortOrder = null, DateTime? EffectiveStartDate = null, DateTime? EffectiveEndDate = null) : ICommand<CatalogResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public class CreateCatalogValidator : AbstractValidator<CreateCatalog>
{
    public CreateCatalogValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.SortOrder).GreaterThanOrEqualTo(0).When(x => x.SortOrder.HasValue)
            .WithMessage("The sort order is a whole number, 0 or more.");
        RuleFor(x => x.EffectiveEndDate).GreaterThanOrEqualTo(x => x.EffectiveStartDate!.Value)
            .When(x => x.EffectiveStartDate.HasValue && x.EffectiveEndDate.HasValue)
            .WithMessage("The effective end date cannot be before its start date.");
    }
}

public class CreateCatalogHandler : ICommandHandler<CreateCatalog, CatalogResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCatalogHandler> _logger;
    public CreateCatalogHandler(ApplicationDbContext context, ILogger<CreateCatalogHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<CatalogResult> Handle(CreateCatalog request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCatalog), request);
        Guard.Against.Null(request, nameof(request));
        var name = request.Name.Trim();

        if (await _context.Set<CRM.Models.Catalog>().AnyAsync(x => x.Name == name, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException($"A catalog named \"{name}\" already exists.");

        var entry = new CRM.Models.Catalog(name, request.Description, request.IsActive)
        {
            Id = request.Id,
            SortOrder = request.SortOrder ?? 0,
            EffectiveStartDate = request.EffectiveStartDate?.Date,
            EffectiveEndDate = request.EffectiveEndDate?.Date,
        };
        await _context.AddAsync(entry, cancellationToken);
        return new CatalogResult(entry.Id, entry.Name, entry.Description, entry.IsActive, 0,
            entry.SortOrder, entry.EffectiveStartDate, entry.EffectiveEndDate);
    }
}
