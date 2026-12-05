// CRM/Currency/Features/CreatingCurrency/V1/CreateCurrency.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Currency.Features.CreatingCurrency.V1;
using CRM.Models;

public record CreateCurrency(string Code, string Name, string? Symbol, decimal ExchangeRate, bool IsCorporate, bool IsActive) : ICommand<CurrencyResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record CurrencyCreatedDomainEvent(Guid Id, string Code, string Name, string? Symbol, decimal ExchangeRate, bool IsCorporate, bool IsActive) : IDomainEvent;

public class CreateCurrencyValidator : AbstractValidator<CreateCurrency>
{
    public CreateCurrencyValidator()
    {
        RuleFor(x => x.Code).NotEmpty().MaximumLength(10);
        RuleFor(x => x.Name).NotEmpty().MaximumLength(50);
        RuleFor(x => x.ExchangeRate).GreaterThan(0);
    }
}

public class CreateCurrencyHandler : ICommandHandler<CreateCurrency, CurrencyResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCurrencyHandler> _logger;
    private readonly IMapper _mapper;
    public CreateCurrencyHandler(ApplicationDbContext context, ILogger<CreateCurrencyHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CurrencyResult> Handle(CreateCurrency request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCurrency), request);
        Guard.Against.Null(request, nameof(request));

        var codeExists = await _context.Set<CRM.Models.Currency>().AnyAsync(x => x.Code == request.Code, cancellationToken);
        if (codeExists)
            throw new Exceptions.CurrencyAlreadyExistsException();

        if (request.IsCorporate)
        {
            var existingCorporates = await _context.Set<CRM.Models.Currency>().Where(x => x.IsCorporate).ToListAsync(cancellationToken);
            foreach (var c in existingCorporates)
                c.IsCorporate = false;
        }

        var newEntity = new CRM.Models.Currency(request.Code, request.Name, request.Symbol, request.ExchangeRate, request.IsCorporate, request.IsActive)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        await _context.SaveChangesAsync(cancellationToken);

        var _event = _mapper.Map<CurrencyCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<CurrencyResult>(entry);
    }
}