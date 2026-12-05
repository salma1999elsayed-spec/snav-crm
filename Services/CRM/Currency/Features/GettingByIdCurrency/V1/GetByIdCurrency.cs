// CRM/Currency/Features/GettingByIdCurrency/V1/GetByIdCurrency.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using FluentValidation;
namespace CRM.Currency.Features.GettingByIdCurrency.V1;
using CRM.Models;

public record GetByIdCurrency(Guid Id) : IQuery<CurrencyResult>;

public class GetByIdCurrencyValidator : AbstractValidator<GetByIdCurrency>
{
    public GetByIdCurrencyValidator()
    {
        RuleFor(x => x.Id).NotEmpty().WithMessage("Id is required!");
    }
}

public class GetByIdCurrencyHandler : IQueryHandler<GetByIdCurrency, CurrencyResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetByIdCurrencyHandler> _logger;
    public GetByIdCurrencyHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetByIdCurrencyHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<CurrencyResult> Handle(GetByIdCurrency request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetByIdCurrency), request);
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Currency>().FindAsync(new object[] { request.Id }, cancellationToken);
        if (entry is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<CurrencyResult>(entry);
    }
}
