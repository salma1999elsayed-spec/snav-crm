// CRM/Currency/Features/DeletingCurrency/V1/DeleteCurrency.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Currency.Features.DeletingCurrency.V1;
using CRM.Models;

public record DeleteCurrency(Guid Id) : ICommand<CurrencyResult>, IInternalCommand;
public record CurrencyDeletedDomainEvent(Guid Id, string Code, string Name, string? Symbol, decimal ExchangeRate, bool IsCorporate, bool IsActive) : IDomainEvent;

public class DeleteCurrencyValidator : AbstractValidator<DeleteCurrency>
{
    public DeleteCurrencyValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("{PropertyName} must not be null");
    }
}

public class DeleteCurrencyHandler : ICommandHandler<DeleteCurrency, CurrencyResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteCurrencyHandler> _logger;
    private readonly IMapper _mapper;
    public DeleteCurrencyHandler(ApplicationDbContext context, ILogger<DeleteCurrencyHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CurrencyResult> Handle(DeleteCurrency request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(DeleteCurrency), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Currency>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        // The corporate currency is the conversion base for every amount (see ConvertCurrency).
        if (exist.IsCorporate)
            throw new BuildingBlocks.Exceptions.ConflictException("The corporate currency cannot be deleted. Mark another currency as corporate first.");

        // Leads and Opportunities hold CurrencyId as a plain string (no FK), so the database will not stop this.
        var id = exist.Id.ToString();
        var inUse = await _context.Set<Lead>().AnyAsync(x => x.CurrencyId == id, cancellationToken)
                 || await _context.Set<Opportunity>().AnyAsync(x => x.CurrencyId == id, cancellationToken);
        if (inUse)
            throw new BuildingBlocks.Exceptions.ConflictException("Currency is used by existing Leads or Opportunities. Deactivate it instead.");

        _context.Remove(exist);

        var _event = _mapper.Map<CurrencyDeletedDomainEvent>(exist);
        exist.AddDomainEvent(_event);
        return _mapper.Map<CurrencyResult>(exist);
    }
}
