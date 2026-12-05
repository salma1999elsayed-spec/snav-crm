// CRM/OrderLineItem/OrderLineItemRules.cs
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.OrderLineItem
{
    // Shared by the create/update/delete line item handlers.
    public static class OrderLineItemRules
    {
        public static async System.Threading.Tasks.Task<CRM.Models.Order> GetEditableOrderAsync(ApplicationDbContext context, Guid orderId, CancellationToken cancellationToken)
        {
            var order = await context.Set<CRM.Models.Order>().FindAsync(new object[] { orderId }, cancellationToken);
            if (order is null)
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Order with this Id ({orderId})");
            if (order.FromErp)
                throw new BuildingBlocks.Exceptions.ConflictException(CRM.Order.ErpOrders.ReadOnlyMessage(order.OrderNumber));
            if (order.Status != "Draft")
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"Order {order.OrderNumber} is {order.Status}. Line items can only change while the order is Draft.");
            return order;
        }

        // Saves the pending line change first so the sum reads it; EfTxBehavior commits both together.
        public static async System.Threading.Tasks.Task RecalculateTotalAsync(ApplicationDbContext context, CRM.Models.Order order, CancellationToken cancellationToken)
        {
            await context.SaveChangesAsync(cancellationToken);
            order.TotalAmount = await context.Set<CRM.Models.OrderLineItem>()
                .Where(x => x.OrderId == order.Id)
                .SumAsync(x => x.TotalPrice, cancellationToken);
        }
    }
}
