using BuildingBlocks.Core.CQRS;
using CRM.Data;
using CRM.Quote.Features.GettingPageQuote.V1;
using Microsoft.EntityFrameworkCore;

namespace CRM.Quote.Features.GettingAllQuote.V1;

/// <summary>
/// Every quote (or an opportunity's), each with what its rows show (grand total, account and opportunity names,
/// currency), so a client listing them needs no call per quote for its lines.
/// </summary>
public record GetAllQuote(Guid? OpportunityId) : IQuery<System.Collections.Generic.List<QuoteResult>>;

public class GetAllQuoteHandler : IQueryHandler<GetAllQuote, System.Collections.Generic.List<QuoteResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllQuoteHandler> _logger;

    public GetAllQuoteHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllQuoteHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<QuoteResult>> Handle(GetAllQuote request, CancellationToken cancellationToken)
    {
        // Copies the ERP sync once made of ERP quotations are left out: those are read from the ERP now (ErpLive).
        var query = _context.Set<CRM.Models.Quote>().AsNoTracking()
            .Where(q => !q.FromErp)
            .Include(q => q.Account)
            .Include(q => q.Opportunity).ThenInclude(o => o!.Account)
            .Include(q => q.Opportunity).ThenInclude(o => o!.PriceBook)
            .AsQueryable();
        if (request.OpportunityId.HasValue) query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);

        var quotes = await query.ToListAsync(cancellationToken);
        var totals = await GetPageQuotesHandler.TotalsQuery(_context, quotes.Select(q => q.Id).ToList())
            .ToDictionaryAsync(t => t.QuoteId, t => t.Total, cancellationToken);
        return quotes.Select(q => GetPageQuotesHandler.ToListRow(_mapper, q, totals)).ToList();
    }
}
