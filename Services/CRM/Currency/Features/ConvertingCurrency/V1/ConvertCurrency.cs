// CRM/Currency/Features/ConvertingCurrency/V1/ConvertCurrency.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Currency.Features.ConvertingCurrency.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record ConvertCurrency(decimal Amount, string FromCurrencyCode) : IQuery<ConvertCurrencyResult>;
public record ConvertCurrencyResult(decimal OriginalAmount, string FromCurrencyCode, decimal ConvertedAmount, string CorporateCurrencyCode);

public class ConvertCurrencyHandler : IQueryHandler<ConvertCurrency, ConvertCurrencyResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<ConvertCurrencyHandler> _logger;
    public ConvertCurrencyHandler(ApplicationDbContext context, ILogger<ConvertCurrencyHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<ConvertCurrencyResult> Handle(ConvertCurrency request, CancellationToken cancellationToken)
    {
        var fromCurrency = await _context.Set<CRM.Models.Currency>().FirstOrDefaultAsync(x => x.Code == request.FromCurrencyCode, cancellationToken);
        if (fromCurrency is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Currency with this Code ({request.FromCurrencyCode})");

        var corporateCurrency = await _context.Set<CRM.Models.Currency>().FirstOrDefaultAsync(x => x.IsCorporate, cancellationToken);
        if (corporateCurrency is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("No Corporate Currency is configured yet.");

        // ExchangeRate is defined as "units of this currency per 1 unit of Corporate Currency"
        var convertedAmount = corporateCurrency.Id == fromCurrency.Id
            ? request.Amount
            : request.Amount / fromCurrency.ExchangeRate;

        return new ConvertCurrencyResult(request.Amount, request.FromCurrencyCode, Math.Round(convertedAmount, 2), corporateCurrency.Code);
    }
}