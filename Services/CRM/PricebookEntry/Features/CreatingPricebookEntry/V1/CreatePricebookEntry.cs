using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.PricebookEntry.Features.CreatingPricebookEntry.V1;
using CRM.Models;

/// <param name="UseStandardPrice">The list price follows the product's Standard Price Book price; ListPrice is then ignored.</param>
public record CreatePricebookEntry(Guid PriceBookId, Guid ProductId, decimal ListPrice, bool IsActive, bool UseStandardPrice = false)
    : ICommand<PricebookEntryResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record PricebookEntryCreatedDomainEvent(Guid Id, Guid PriceBookId, Guid ProductId, decimal ListPrice, bool IsActive) : IDomainEvent;

public class CreatePricebookEntryValidator : AbstractValidator<CreatePricebookEntry>
{
    public CreatePricebookEntryValidator()
    {
        RuleFor(x => x.PriceBookId).NotEmpty();
        RuleFor(x => x.ProductId).NotEmpty();
        RuleFor(x => x.ListPrice).GreaterThanOrEqualTo(0);
    }
}

public class CreatePricebookEntryHandler : ICommandHandler<CreatePricebookEntry, PricebookEntryResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreatePricebookEntryHandler> _logger;
    private readonly IMapper _mapper;
    public CreatePricebookEntryHandler(ApplicationDbContext context, ILogger<CreatePricebookEntryHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<PricebookEntryResult> Handle(CreatePricebookEntry request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreatePricebookEntry), request);
        Guard.Against.Null(request, nameof(request));

        var priceBook = await _context.Set<CRM.Models.PriceBook>().Where(x => x.Id == request.PriceBookId)
            .Select(x => new { x.IsStandard, x.Currency }).FirstOrDefaultAsync(cancellationToken);
        if (priceBook is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Price Book with this Id ({request.PriceBookId})");

        var productExists = await _context.Set<CRM.Models.Product>().AnyAsync(x => x.Id == request.ProductId, cancellationToken);
        if (!productExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Product with this Id ({request.ProductId})");

        var duplicate = await _context.Set<CRM.Models.PricebookEntry>()
            .AnyAsync(x => x.PriceBookId == request.PriceBookId && x.ProductId == request.ProductId, cancellationToken);
        if (duplicate)
            throw new Exceptions.PricebookEntryAlreadyExistsException();

        // Inheriting only means something outside the Standard book, and only once there is a
        // standard price to inherit.
        var useStandard = request.UseStandardPrice && !priceBook.IsStandard;
        if (useStandard && !await SellableEntry.SameCurrencyAsStandardAsync(_context, priceBook.Currency, cancellationToken))
            throw new BuildingBlocks.Exceptions.ValidationException("This price book is in another currency than the Standard Price Book, so it cannot use the standard price. Enter a list price.");
        // A product goes into a custom price book only once it has a standard price
        // (an entry in the Standard Price Book), whether the custom entry inherits it or not.
        var standardPrice = priceBook.IsStandard ? null : await StandardPrice.ForProductAsync(_context, request.ProductId, cancellationToken);
        if (!priceBook.IsStandard && standardPrice is null)
            throw new BuildingBlocks.Exceptions.ValidationException("This product has no standard price yet. Add it to the Standard Price Book first.");
        if (!useStandard) { standardPrice = null; }

        var newEntity = new CRM.Models.PricebookEntry(request.PriceBookId, request.ProductId, standardPrice ?? request.ListPrice, request.IsActive)
        {
            Id = request.Id,
            UseStandardPrice = useStandard,
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<PricebookEntryCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        // The answer names the entry's product (ProductName, ProductCode), as a read does.
        await _context.Entry(entry).Reference(x => x.Product).LoadAsync(cancellationToken);
        return _mapper.Map<PricebookEntryResult>(entry);
    }
}