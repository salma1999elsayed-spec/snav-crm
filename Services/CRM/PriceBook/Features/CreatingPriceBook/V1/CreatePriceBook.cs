using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.PriceBook.Features.CreatingPriceBook.V1;
using CRM.Models;

public record CreatePriceBook(string? Code, string Name, string? Currency, bool IsActive, bool IsStandard,
    string? Description = null, DateTime? ValidFrom = null, DateTime? ValidTo = null) : ICommand<PriceBookResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record PriceBookCreatedDomainEvent(Guid Id, string? Code, string Name, string? Currency, bool IsActive, bool IsStandard) : IDomainEvent;

public class CreatePriceBookValidator : AbstractValidator<CreatePriceBook>
{
    public CreatePriceBookValidator()
    {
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

public class CreatePriceBookHandler : ICommandHandler<CreatePriceBook, PriceBookResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreatePriceBookHandler> _logger;
    private readonly IMapper _mapper;
    public CreatePriceBookHandler(ApplicationDbContext context, ILogger<CreatePriceBookHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<PriceBookResult> Handle(CreatePriceBook request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreatePriceBook), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<CRM.Models.PriceBook>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.PriceBookAlreadyExistsException();
        }

        if (request.ValidFrom.HasValue && request.ValidTo.HasValue && request.ValidTo < request.ValidFrom)
            throw new BuildingBlocks.Exceptions.ValidationException("Valid To cannot be before Valid From.");

        // There is exactly one Standard Price Book; every other book's standard prices come from it.
        if (request.IsStandard && await _context.Set<CRM.Models.PriceBook>().AnyAsync(x => x.IsStandard, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException("A Standard Price Book already exists.");

        var newEntity = new CRM.Models.PriceBook(request.Code, request.Name, request.Currency,
            // The Standard Price Book is always active.
            request.IsStandard || request.IsActive, request.IsStandard)
        {
            Id = request.Id,
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            ValidFrom = request.ValidFrom,
            ValidTo = request.ValidTo,
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<PriceBookCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<PriceBookResult>(entry);
    }
}
