// CRM/Currency/Features/UpdatingCurrency/V1/UpdateCurrency.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Currency.Features.UpdatingCurrency.V1;
using CRM.Models;

public record UpdateCurrency(Guid Id, string Name, string? Symbol, decimal ExchangeRate, bool IsCorporate, bool IsActive) : ICommand<CurrencyResult>, IInternalCommand;
public record CurrencyUpdatedDomainEvent(Guid Id, string Code, string Name, string? Symbol, decimal ExchangeRate, bool IsCorporate, bool IsActive) : IDomainEvent;

public class UpdateCurrencyValidator : AbstractValidator<UpdateCurrency>
{
    public UpdateCurrencyValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(50);
        RuleFor(x => x.ExchangeRate).GreaterThan(0);
    }
}

public class UpdateCurrencyHandler : ICommandHandler<UpdateCurrency, CurrencyResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateCurrencyHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateCurrencyHandler(ApplicationDbContext context, ILogger<UpdateCurrencyHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CurrencyResult> Handle(UpdateCurrency request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Currency>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        if (request.IsCorporate && !exist.IsCorporate)
        {
            var existingCorporates = await _context.Set<CRM.Models.Currency>().Where(x => x.IsCorporate && x.Id != request.Id).ToListAsync(cancellationToken);
            foreach (var c in existingCorporates)
                c.IsCorporate = false;
        }

        var entry = exist with
        {
            Name = request.Name,
            Symbol = request.Symbol,
            ExchangeRate = request.ExchangeRate,
            IsCorporate = request.IsCorporate,
            IsActive = request.IsActive
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<CurrencyUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<CurrencyResult>(entry);
    }
}