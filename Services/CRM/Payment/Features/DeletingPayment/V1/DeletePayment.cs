// CRM/Payment/Features/DeletingPayment/V1/DeletePayment.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
namespace CRM.Payment.Features.DeletingPayment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

// Removes a payment entered by mistake; the invoice balance follows automatically.
public record DeletePayment(Guid Id) : ICommand<bool>;
public record PaymentDeletedDomainEvent(Guid Id, Guid InvoiceId, decimal Amount) : IDomainEvent;

public class DeletePaymentHandler : ICommandHandler<DeletePayment, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeletePaymentHandler> _logger;
    public DeletePaymentHandler(ApplicationDbContext context, ILogger<DeletePaymentHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeletePayment request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Payment>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        entry.AddDomainEvent(new PaymentDeletedDomainEvent(entry.Id, entry.InvoiceId, entry.Amount));
        _context.Set<CRM.Models.Payment>().Remove(entry);
        return true;
    }
}
