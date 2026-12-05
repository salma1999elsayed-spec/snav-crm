// CRM/Currency/Features/GettingAllCurrency/V1/GetAllCurrency.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Currency.Features.GettingAllCurrency.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

// Ids narrows to specific records (gRPC GetAllByIds); Search matches Code or Name.
public record GetAllCurrency(bool? ActiveOnly, List<string>? Ids = null, string? Search = null) : IQuery<System.Collections.Generic.List<CurrencyResult>>;

public class GetAllCurrencyHandler : IQueryHandler<GetAllCurrency, System.Collections.Generic.List<CurrencyResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllCurrencyHandler> _logger;
    public GetAllCurrencyHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllCurrencyHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CurrencyResult>> Handle(GetAllCurrency request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetAllCurrency), request);
        var query = _context.Set<CRM.Models.Currency>().AsQueryable();
        if (request.ActiveOnly == true) query = query.Where(x => x.IsActive);
        if (request.Ids != null && request.Ids.Any()) query = query.Where(x => request.Ids.Contains(x.Id.ToString()));
        if (!string.IsNullOrWhiteSpace(request.Search)) query = query.Where(x => x.Code.Contains(request.Search) || x.Name.Contains(request.Search));

        var entries = await query.OrderBy(x => x.Code).ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<CurrencyResult>>(entries);
    }
}
