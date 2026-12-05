using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Order.Features.GettingPageOrder.V1;

/// <summary>
/// One page of orders for the order list: searched (number, account, opportunity, quote), filtered by field
/// (Status, FromErp, AccountId, OpportunityId, QuoteId...) and sorted on the server, newest first by default.
/// Each row carries what the list shows: account, opportunity and quote names, whether it is invoiced, its
/// currency (a CRM order's comes from its opportunity's price book) and when it was created.
/// </summary>
public record GetPageOrders(string? Search = null) : IQuery<GetPageOrdersResult>
{
    public CommonGetPageReqDto? GrpcReq { get; init; }
}

public record GetPageOrdersResult(List<OrderResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageOrdersHandler : IQueryHandler<GetPageOrders, GetPageOrdersResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageOrdersHandler> _logger;

    public GetPageOrdersHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageOrdersHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageOrdersResult> Handle(GetPageOrders request, CancellationToken cancellationToken)
    {
        var (pageIndex, pageSize) = ListPaging.Resolve(_settings, request.GrpcReq);
        var query = BuildQuery(_context, request, _logger);

        var count = await query.CountAsync(cancellationToken);
        var orders = await query.OrderForPaging().Skip((pageIndex - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);
        var invoiced = (await InvoicedQuery(_context, orders.Select(o => o.Id).ToList()).ToListAsync(cancellationToken)).ToHashSet();

        var items = orders.Select(o => ToListRow(_mapper, o, invoiced)).ToList();
        return new GetPageOrdersResult(items, ListPaging.PageInfo(pageIndex, pageSize, count));
    }

    /// <summary>
    /// An order as a list row: account, opportunity and quote names, whether it is invoiced, its currency and
    /// price book (a CRM order's from its opportunity), when it was created. Expects Account, Quote and
    /// Opportunity (with its PriceBook) loaded.
    /// </summary>
    internal static OrderResult ToListRow(IMapper mapper, CRM.Models.Order o, IReadOnlySet<Guid> invoiced) => mapper.Map<OrderResult>(o) with
    {
        AccountName = ErpOrders.AccountName(o.Account),
        OpportunityName = o.Opportunity?.Description ?? o.Opportunity?.Name,
        QuoteNumber = o.Quote?.ErpNo,
        Invoiced = invoiced.Contains(o.Id),
        PriceBookId = o.PriceBookId ?? o.Opportunity?.PriceBookId,
        CurrencyCode = o.CurrencyCode ?? o.Opportunity?.PriceBook?.Currency,
        CreatedAt = o.CreatedAt,
    };

    /// <summary>The orders the page is cut from, searched, filtered and sorted.</summary>
    internal static IQueryable<CRM.Models.Order> BuildQuery(ApplicationDbContext context, GetPageOrders request, ILogger logger)
    {
        var search = request.Search?.Trim();

        // A filter is one per field, so an amount range comes as two keys of its own, applied here.
        var filters = new Google.Protobuf.Collections.MapField<string, CommonPropFilterItemDto>();
        decimal? min = null, max = null;
        foreach (var (key, value) in request.GrpcReq?.Filters ?? new Google.Protobuf.Collections.MapField<string, CommonPropFilterItemDto>())
        {
            if (string.Equals(key, ListSource.Filter, StringComparison.OrdinalIgnoreCase))
                continue;
            if (string.Equals(key, TotalAmountMin, StringComparison.OrdinalIgnoreCase))
                min = ParseAmount(value.Value);
            else if (string.Equals(key, TotalAmountMax, StringComparison.OrdinalIgnoreCase))
                max = ParseAmount(value.Value);
            else
                filters.Add(key, value);
        }

        // Copies the ERP sync once made of ERP sales orders are left out: those are read from the ERP now.
        return context.Set<CRM.Models.Order>().AsNoTracking()
            .Where(o => !o.FromErp)
            .Include(o => o.Account)
            .Include(o => o.Quote)
            .Include(o => o.Opportunity).ThenInclude(p => p!.PriceBook)
            .Where(o => string.IsNullOrEmpty(search)
                || o.OrderNumber.Contains(search)
                || (o.Account != null && ((o.Account.Name != null && o.Account.Name.Contains(search))
                    || (o.Account.Description != null && o.Account.Description.Contains(search))))
                || (o.Opportunity != null && o.Opportunity.Description != null && o.Opportunity.Description.Contains(search))
                || (o.Quote != null && (o.Quote.Name.Contains(search) || (o.Quote.ErpNo != null && o.Quote.ErpNo.Contains(search)))))
            .Where(o => min == null || o.TotalAmount >= min)
            .Where(o => max == null || o.TotalAmount <= max)
            .ApplyCrmFilters<CRM.Models.Order, Guid>(filters, logger)
            .ApplyOrdersOrNewest<CRM.Models.Order, Guid>(request.GrpcReq?.Orders ?? new(), logger);
    }

    /// <summary>The order list's amount range: total at least / at most this.</summary>
    public const string TotalAmountMin = "TotalAmountMin";
    public const string TotalAmountMax = "TotalAmountMax";

    private static decimal? ParseAmount(string? value)
        => decimal.TryParse(value, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var amount) ? amount : null;

    /// <summary>Which of these orders have an invoice.</summary>
    internal static IQueryable<Guid> InvoicedQuery(ApplicationDbContext context, List<Guid> orderIds)
    {
        var ids = orderIds.Select(id => (Guid?)id).ToList();
        return context.Set<CRM.Models.Invoice>().AsNoTracking()
            .Where(i => ids.Contains(i.OrderId))
            .Select(i => i.OrderId!.Value)
            .Distinct();
    }
}
