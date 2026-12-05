// CRM/Invoice/Features/GettingAllInvoice/V1/GetAllInvoice.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Invoice.Features.GettingAllInvoice.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

// PaymentStatus is derived, so it is filtered after loading. Line items are left out of the list; use GetByIdInvoice.
public record GetAllInvoice(Guid? AccountId, Guid? OrderId, Guid? OpportunityId, string? PaymentStatus) : IQuery<List<InvoiceResult>>;

public class GetAllInvoiceHandler : IQueryHandler<GetAllInvoice, List<InvoiceResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetAllInvoiceHandler> _logger;
    public GetAllInvoiceHandler(ApplicationDbContext context, ILogger<GetAllInvoiceHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<List<InvoiceResult>> Handle(GetAllInvoice request, CancellationToken cancellationToken)
    {
        // Copies the ERP sync once made of ERP sales invoices are left out: those are read from the ERP now (ErpLive).
        var query = _context.Set<CRM.Models.Invoice>()
            .Where(x => !x.FromErp)
            .Include(x => x.Order)
            .Include(x => x.Account)
            .Include(x => x.Payments)
            .AsNoTracking();
        if (request.AccountId.HasValue) query = query.Where(x => x.AccountId == request.AccountId.Value);
        if (request.OrderId.HasValue) query = query.Where(x => x.OrderId == request.OrderId.Value);
        if (request.OpportunityId.HasValue) query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);

        var today = DateTime.UtcNow.Date;
        var results = (await query.OrderByDescending(x => x.InvoiceDate).ToListAsync(cancellationToken))
            .Select(x => InvoiceCalculator.ToResult(x, today));
        if (!string.IsNullOrWhiteSpace(request.PaymentStatus))
            results = results.Where(x => x.PaymentStatus == request.PaymentStatus);
        return results.ToList();
    }
}
