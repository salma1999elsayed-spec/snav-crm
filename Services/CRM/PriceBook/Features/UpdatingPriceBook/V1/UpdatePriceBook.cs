using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.PriceBook.Features.UpdatingPriceBook.V1;
using CRM.Models;

/// <param name="Description">Null keeps the stored description; an empty string clears it.</param>
/// <param name="ValidFrom">Always written: null clears it, like ValidTo.</param>
public record UpdatePriceBook(Guid Id, string? Code, string Name, string? Currency, bool IsActive, bool IsStandard,
    string? Description = null, DateTime? ValidFrom = null, DateTime? ValidTo = null) : ICommand<PriceBookResult>, IInternalCommand;
public record PriceBookUpdatedDomainEvent(Guid Id, string? Code, string Name, string? Currency, bool IsActive, bool IsStandard) : IDomainEvent;

public class UpdatePriceBookValidator : AbstractValidator<UpdatePriceBook>
{
    public UpdatePriceBookValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Description).MaximumLength(1000);
        // Every price book names its currency (ISO code: USD, SAR, EGP...); its entries are priced in it.
        RuleFor(x => x.Currency).NotEmpty().WithMessage("Choose the price book's currency.")
            .Matches("^[A-Za-z]{3}$").WithMessage("The currency is a 3-letter code, such as USD or SAR.");
        RuleFor(x => x.ValidTo).GreaterThanOrEqualTo(x => x.ValidFrom)
            .When(x => x.ValidFrom.HasValue && x.ValidTo.HasValue)
            .WithMessage("Valid To cannot be before Valid From.");
    }
}

public class UpdatePriceBookHandler : ICommandHandler<UpdatePriceBook, PriceBookResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdatePriceBookHandler> _logger;
    private readonly IMapper _mapper;
    public UpdatePriceBookHandler(ApplicationDbContext context, ILogger<UpdatePriceBookHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<PriceBookResult> Handle(UpdatePriceBook request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.PriceBook>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        if (request.ValidFrom.HasValue && request.ValidTo.HasValue && request.ValidTo < request.ValidFrom)
            throw new BuildingBlocks.Exceptions.ValidationException("Valid To cannot be before Valid From.");

        // A book cannot stop being the Standard one (every inherited price hangs off it), and a
        // second one cannot be made.
        var isStandard = exist.IsStandard || request.IsStandard;
        if (isStandard && !exist.IsStandard &&
            await _context.Set<CRM.Models.PriceBook>().AnyAsync(x => x.IsStandard && x.Id != request.Id, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException("A Standard Price Book already exists.");

        var entry = exist with
        {
            Code = request.Code,
            Name = request.Name,
            Currency = request.Currency,
            // The Standard Price Book is always active.
            IsActive = isStandard || request.IsActive,
            IsStandard = isStandard,
            Description = request.Description is null ? exist.Description
                : (string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim()),
            ValidFrom = request.ValidFrom,
            ValidTo = request.ValidTo,
        };
        // A custom book moved to another currency than the Standard one stops inheriting the standard
        // price: its entries keep the price they have, now as their own list price.
        if (!isStandard && !string.Equals(exist.Currency?.Trim(), request.Currency?.Trim(), StringComparison.OrdinalIgnoreCase)
            && !await CRM.PricebookEntry.SellableEntry.SameCurrencyAsStandardAsync(_context, request.Currency, cancellationToken))
        {
            var inheriting = await _context.Set<CRM.Models.PricebookEntry>()
                .Where(e => e.PriceBookId == exist.Id && e.UseStandardPrice).ToListAsync(cancellationToken);
            foreach (var e in inheriting) { e.UseStandardPrice = false; }
        }
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<PriceBookUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<PriceBookResult>(entry);
    }
}
