// CRM/OrderLineItem/Features/DeletingOrderLineItem/V1/DeleteOrderLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OrderLineItem.Features.DeletingOrderLineItem.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteOrderLineItem(Guid Id) : ICommand<bool>;

public class DeleteOrderLineItemHandler : ICommandHandler<DeleteOrderLineItem, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteOrderLineItemHandler> _logger;
    public DeleteOrderLineItemHandler(ApplicationDbContext context, ILogger<DeleteOrderLineItemHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteOrderLineItem request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.OrderLineItem>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var order = await OrderLineItemRules.GetEditableOrderAsync(_context, entry.OrderId, cancellationToken);

        _context.Set<CRM.Models.OrderLineItem>().Remove(entry);
        await OrderLineItemRules.RecalculateTotalAsync(_context, order, cancellationToken);
        return true;
    }
}
