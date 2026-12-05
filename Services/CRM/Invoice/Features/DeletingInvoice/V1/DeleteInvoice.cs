// CRM/Invoice/Features/DeletingInvoice/V1/DeleteInvoice.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
namespace CRM.Invoice.Features.DeletingInvoice.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteInvoice(Guid Id) : ICommand<bool>;
public record InvoiceDeletedDomainEvent(Guid Id, string InvoiceNumber, Guid? OrderId) : IDomainEvent;

public class DeleteInvoiceHandler : ICommandHandler<DeleteInvoice, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteInvoiceHandler> _logger;
    public DeleteInvoiceHandler(ApplicationDbContext context, ILogger<DeleteInvoiceHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteInvoice request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Invoice>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        // The next ERP sync would only bring it back.
        if (entry.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException(CRM.Invoice.ErpInvoices.ReadOnlyMessage(entry.InvoiceNumber));

        var hasPayments = await _context.Set<CRM.Models.Payment>().AnyAsync(x => x.InvoiceId == request.Id, cancellationToken);
        if (hasPayments)
            throw new BuildingBlocks.Exceptions.ConflictException($"{entry.InvoiceNumber} has payments recorded against it. Remove the payments before deleting the invoice.");

        entry.AddDomainEvent(new InvoiceDeletedDomainEvent(entry.Id, entry.InvoiceNumber, entry.OrderId));
        _context.Set<CRM.Models.Invoice>().Remove(entry);
        return true;
    }
}
