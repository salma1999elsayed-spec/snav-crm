// CRM/Order/Features/DeletingOrder/V1/DeleteOrder.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Order.Features.DeletingOrder.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteOrder(Guid Id) : ICommand<bool>;

public class DeleteOrderHandler : ICommandHandler<DeleteOrder, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteOrderHandler> _logger;
    public DeleteOrderHandler(ApplicationDbContext context, ILogger<DeleteOrderHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteOrder request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Order>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        // The next ERP sync would only bring it back.
        if (entry.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException(CRM.Order.ErpOrders.ReadOnlyMessage(entry.OrderNumber));

        var invoice = await _context.Set<CRM.Models.Invoice>().FirstOrDefaultAsync(x => x.OrderId == request.Id, cancellationToken);
        if (invoice is not null)
            throw new BuildingBlocks.Exceptions.ConflictException($"{entry.OrderNumber} is invoiced on {invoice.InvoiceNumber} and cannot be deleted.");

        _context.Set<CRM.Models.Order>().Remove(entry);
        return true;
    }
}