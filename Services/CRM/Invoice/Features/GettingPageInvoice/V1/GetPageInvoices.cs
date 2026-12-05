using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Google.Protobuf.Collections;
using Microsoft.EntityFrameworkCore;

namespace CRM.Invoice.Features.GettingPageInvoice.V1;

/// <summary>
/// One page of invoices for the invoice list: searched (number, account, order), filtered by field (FromErp,
/// AccountId, OrderId...) and by PaymentStatus, and sorted on the server, newest first by default. Payment status
/// is derived (see InvoiceCalculator), so its filter is the same rule written for the database, letting a page of
/// Overdue invoices come straight from it. Line items are left out of the list; use GetByIdInvoice.
/// </summary>
public record GetPageInvoices(string? Search = null) : IQuery<GetPageInvoicesResult>
{
    public CommonGetPageReqDto? GrpcReq { get; init; }
}

public record GetPageInvoicesResult(List<InvoiceResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageInvoicesHandler : IQueryHandler<GetPageInvoices, GetPageInvoicesResult>
{
    private const string PaymentStatusFilter = "PaymentStatus";

    private readonly ApplicationDbContext _context;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageInvoicesHandler> _logger;

    public GetPageInvoicesHandler(ApplicationDbContext context, ISettings settings, ILogger<GetPageInvoicesHandler> logger)
    {
        _context = context;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageInvoicesResult> Handle(GetPageInvoices request, CancellationToken cancellationToken)
    {
        var (pageIndex, pageSize) = ListPaging.Resolve(_settings, request.GrpcReq);
        var today = DateTime.UtcNow.Date;
        var query = BuildQuery(_context, request, today, _logger);

        var count = await query.CountAsync(cancellationToken);
        var invoices = await query.OrderForPaging().Skip((pageIndex - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);
        var items = invoices.Select(x => InvoiceCalculator.ToResult(x, today) with { Items = new() }).ToList();

        return new GetPageInvoicesResult(items, ListPaging.PageInfo(pageIndex, pageSize, count));
    }

    /// <summary>The CRM invoices the page is cut from: searched, filtered (PaymentStatus by its rule) and sorted. Copies the ERP sync once made of ERP invoices are left out.</summary>
    internal static IQueryable<CRM.Models.Invoice> BuildQuery(ApplicationDbContext context, GetPageInvoices request, DateTime today, ILogger logger)
    {
        var search = request.Search?.Trim();

        // PaymentStatus is not a column: it is taken out of the field filters and applied as a rule.
        var filters = new MapField<string, CommonPropFilterItemDto>();
        string? paymentStatus = null;
        foreach (var (key, value) in request.GrpcReq?.Filters ?? new MapField<string, CommonPropFilterItemDto>())
        {
            if (string.Equals(key, ListSource.Filter, StringComparison.OrdinalIgnoreCase))
                continue;
            if (string.Equals(key, PaymentStatusFilter, StringComparison.OrdinalIgnoreCase))
                paymentStatus = value.Value;
            else
                filters.Add(key, value);
        }

        var query = context.Set<CRM.Models.Invoice>().AsNoTracking()
            .Where(x => !x.FromErp)
            .Include(x => x.Order)
            .Include(x => x.Account)
            .Include(x => x.Payments)
            .Where(x => string.IsNullOrEmpty(search)
                || x.InvoiceNumber.Contains(search)
                || (x.Account != null && ((x.Account.Name != null && x.Account.Name.Contains(search))
                    || (x.Account.Description != null && x.Account.Description.Contains(search))))
                || (x.Order != null && x.Order.OrderNumber.Contains(search))
                // The opportunity it was sold on, through its order (an invoice names no opportunity of its own here).
                || (x.Order != null && x.Order.Opportunity != null && x.Order.Opportunity.Description != null
                    && x.Order.Opportunity.Description.Contains(search)))
            .ApplyCrmFilters<CRM.Models.Invoice, Guid>(filters, logger);
        query = WithPaymentStatus(query, paymentStatus, today);
        return (request.GrpcReq?.Orders?.Count ?? 0) > 0
            ? query.ApplyOrdersOrNewest<CRM.Models.Invoice, Guid>(request.GrpcReq!.Orders, logger)
            : query.OrderByDescending(x => x.InvoiceDate).ThenByDescending(x => x.CreatedAt);
    }

    /// <summary>
    /// InvoiceCalculator.PaymentStatus, as a query: paid is the ERP's paid amount for an ERP invoice, else the
    /// sum of its payments; Paid when nothing is owed, Overdue when something is owed past the due date, then
    /// Partial or Unpaid. An unknown status filters nothing out.
    /// </summary>
    internal static IQueryable<CRM.Models.Invoice> WithPaymentStatus(IQueryable<CRM.Models.Invoice> query, string? status, DateTime today)
    {
        switch (status)
        {
            case InvoicePaymentStatuses.Paid:
                return query.Where(x => x.TotalAmount - (x.FromErp && x.ErpPaidAmount != null ? x.ErpPaidAmount.Value : (x.Payments.Sum(p => (decimal?)p.Amount) ?? 0)) <= 0);
            case InvoicePaymentStatuses.Overdue:
                return query.Where(x => x.TotalAmount - (x.FromErp && x.ErpPaidAmount != null ? x.ErpPaidAmount.Value : (x.Payments.Sum(p => (decimal?)p.Amount) ?? 0)) > 0
                    && x.DueDate < today);
            case InvoicePaymentStatuses.Partial:
                return query.Where(x => x.TotalAmount - (x.FromErp && x.ErpPaidAmount != null ? x.ErpPaidAmount.Value : (x.Payments.Sum(p => (decimal?)p.Amount) ?? 0)) > 0
                    && x.DueDate >= today
                    && (x.FromErp && x.ErpPaidAmount != null ? x.ErpPaidAmount.Value : (x.Payments.Sum(p => (decimal?)p.Amount) ?? 0)) > 0);
            case InvoicePaymentStatuses.Unpaid:
                return query.Where(x => x.TotalAmount - (x.FromErp && x.ErpPaidAmount != null ? x.ErpPaidAmount.Value : (x.Payments.Sum(p => (decimal?)p.Amount) ?? 0)) > 0
                    && x.DueDate >= today
                    && (x.FromErp && x.ErpPaidAmount != null ? x.ErpPaidAmount.Value : (x.Payments.Sum(p => (decimal?)p.Amount) ?? 0)) <= 0);
            default:
                return query;
        }
    }
}
