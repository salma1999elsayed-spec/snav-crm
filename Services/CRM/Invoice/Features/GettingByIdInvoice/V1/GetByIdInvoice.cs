// CRM/Invoice/Features/GettingByIdInvoice/V1/GetByIdInvoice.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Invoice.Features.GettingByIdInvoice.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdInvoice(Guid Id) : IQuery<InvoiceResult>;

public class GetByIdInvoiceHandler : IQueryHandler<GetByIdInvoice, InvoiceResult>
{
    private readonly ApplicationDbContext _context;
    public GetByIdInvoiceHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<InvoiceResult> Handle(GetByIdInvoice request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await InvoiceQueries.LoadFullAsync(_context, request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return InvoiceCalculator.ToResult(entry, DateTime.UtcNow.Date);
    }
}

public static class InvoiceQueries
{
    // Everything InvoiceCalculator.ToResult shows.
    public static System.Threading.Tasks.Task<CRM.Models.Invoice?> LoadFullAsync(ApplicationDbContext context, Guid id, CancellationToken cancellationToken) =>
        context.Set<CRM.Models.Invoice>()
            .Include(x => x.Order)
            .Include(x => x.Account)
            .Include(x => x.LineItems)
            .Include(x => x.Payments)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
}
