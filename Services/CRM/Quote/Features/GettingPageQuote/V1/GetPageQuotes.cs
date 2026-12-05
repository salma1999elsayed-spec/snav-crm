using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Quote.Features.GettingPageQuote.V1;

/// <summary>
/// One page of quotes for the quote list: searched (name, ERP number, account, opportunity), filtered by field
/// (Status, FromErp, IsSynced, AccountId, OpportunityId...) and sorted on the server, newest first by default.
/// Each row carries what the list shows: its grand total, account and opportunity names, and its currency
/// (a CRM quote's comes from its opportunity's price book).
/// </summary>
public record GetPageQuotes(string? Search = null) : IQuery<GetPageQuotesResult>
{
    public CommonGetPageReqDto? GrpcReq { get; init; }
}

public record GetPageQuotesResult(List<QuoteResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageQuotesHandler : IQueryHandler<GetPageQuotes, GetPageQuotesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageQuotesHandler> _logger;

    public GetPageQuotesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageQuotesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageQuotesResult> Handle(GetPageQuotes request, CancellationToken cancellationToken)
    {
        var (pageIndex, pageSize) = ListPaging.Resolve(_settings, request.GrpcReq);
        var query = BuildQuery(_context, request, _logger);

        var count = await query.CountAsync(cancellationToken);
        var quotes = await query.OrderForPaging().Skip((pageIndex - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);
        var totals = await TotalsQuery(_context, quotes.Select(q => q.Id).ToList())
            .ToDictionaryAsync(t => t.QuoteId, t => t.Total, cancellationToken);

        var items = quotes.Select(q => ToListRow(_mapper, q, totals)).ToList();
        return new GetPageQuotesResult(items, ListPaging.PageInfo(pageIndex, pageSize, count));
    }

    /// <summary>
    /// A quote as a list row: its grand total, its account (its own, or its opportunity's) and opportunity
    /// names, and its currency and price book (a CRM quote's from its opportunity). Expects Account and
    /// Opportunity (with its Account and PriceBook) loaded.
    /// </summary>
    internal static QuoteResult ToListRow(IMapper mapper, CRM.Models.Quote q, IReadOnlyDictionary<Guid, decimal> totals)
    {
        var account = q.Account ?? q.Opportunity?.Account;
        return mapper.Map<QuoteResult>(q) with
        {
            AccountId = q.AccountId ?? q.Opportunity?.AccountId,
            AccountName = ErpQuotes.AccountName(account),
            OpportunityName = q.Opportunity?.Description ?? q.Opportunity?.Name,
            PriceBookId = q.PriceBookId ?? q.Opportunity?.PriceBookId,
            CurrencyCode = q.CurrencyCode ?? q.Opportunity?.PriceBook?.Currency,
            GrandTotal = Math.Round(totals.GetValueOrDefault(q.Id), 2),
        };
    }

    /// <summary>The CRM quotes the page is cut from, searched, filtered and sorted. Copies the ERP sync once made of ERP quotations are left out.</summary>
    internal static IQueryable<CRM.Models.Quote> BuildQuery(ApplicationDbContext context, GetPageQuotes request, ILogger logger)
    {
        var search = request.Search?.Trim();
        return context.Set<CRM.Models.Quote>().AsNoTracking()
            .Where(q => !q.FromErp)
            .Include(q => q.Account)
            .Include(q => q.Opportunity).ThenInclude(o => o!.Account)
            .Include(q => q.Opportunity).ThenInclude(o => o!.PriceBook)
            .Where(q => string.IsNullOrEmpty(search)
                || q.Name.Contains(search)
                || (q.ErpNo != null && q.ErpNo.Contains(search))
                || (q.Account != null && ((q.Account.Name != null && q.Account.Name.Contains(search))
                    || (q.Account.Description != null && q.Account.Description.Contains(search))))
                || (q.Opportunity != null && ((q.Opportunity.Description != null && q.Opportunity.Description.Contains(search))
                    || (q.Opportunity.Account != null && q.Opportunity.Account.Description != null && q.Opportunity.Account.Description.Contains(search)))))
            .ApplyCrmFilters<CRM.Models.Quote, Guid>(ListSource.WithoutSource(request.GrpcReq?.Filters), logger)
            .ApplyOrdersOrNewest<CRM.Models.Quote, Guid>(request.GrpcReq?.Orders ?? new(), logger);
    }

    /// <summary>Each quote's grand total: the sum of its line totals.</summary>
    internal static IQueryable<QuoteTotal> TotalsQuery(ApplicationDbContext context, List<Guid> quoteIds)
        => context.Set<CRM.Models.QuoteLineItem>().AsNoTracking()
            .Where(l => quoteIds.Contains(l.QuoteId))
            .GroupBy(l => l.QuoteId)
            .Select(g => new QuoteTotal(g.Key, g.Sum(l => l.TotalPrice)));

    internal record QuoteTotal(Guid QuoteId, decimal Total);
}
