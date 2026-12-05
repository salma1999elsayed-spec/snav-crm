using CRM.Order.Features.CreatingOrder.V1;
using CRM.Order.Features.DeletingOrder.V1;
using CRM.Order.Features.GettingAllOrder.V1;
using CRM.Order.Features.GettingByIdOrder.V1;
using CRM.Order.Features.GettingPageOrder.V1;
using CRM.Order.Features.UpdatingOrder.V1;
using CRM.OrderLineItem.Features.CreatingOrderLineItem.V1;
using CRM.OrderLineItem.Features.DeletingOrderLineItem.V1;
using CRM.OrderLineItem.Features.GettingAllOrderLineItem.V1;
using CRM.OrderLineItem.Features.UpdatingOrderLineItem.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Order
{
    /// <summary>An order. Optional references come as "" (none); <c>contractId</c> on an edit: absent keeps, "" removes.</summary>
    public sealed record OrderBody(Guid? Id, string? OrderNumber, Guid? AccountId, Guid? OpportunityId, Guid? ContractId, Guid? QuoteId,
        string? Status, DateTime? OrderDate);

    /// <summary>An order edit; <c>contractId</c> left out (null) keeps the contract, "" takes it off.</summary>
    public sealed record OrderUpdateBody(Guid? Id, string? Status, DateTime? OrderDate, string? ContractId);

    public sealed record OrderListBody(Guid? AccountId, Guid? OpportunityId, string? Status);

    /// <summary>
    /// Orders: <c>Orders/v1</c> POST, PUT (status, date, contract), <c>/{id}</c> GET and DELETE, <c>/page</c> (names,
    /// invoiced), <c>/GetAll</c> and <c>/all</c> { accountId, opportunityId, status }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Orders/v1")]
    public class OrderRestEndpoints : RestControllerBase
    {
        public OrderRestEndpoints(ILogger<OrderRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] OrderBody body, CancellationToken ct) =>
            Send(new CreateOrder(body.OrderNumber?.Trim() ?? "", body.AccountId ?? Guid.Empty, RealId(body.OpportunityId), RealId(body.ContractId),
                RealId(body.QuoteId), string.IsNullOrWhiteSpace(body.Status) ? "Draft" : body.Status!, body.OrderDate), ct);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] OrderUpdateBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the order to change.");
            var stored = await Mediator.Send(new GetByIdOrder(id), ct);
            return await Send(new UpdateOrder(id, string.IsNullOrWhiteSpace(body.Status) ? stored.Status : body.Status!,
                body.OrderDate ?? stored.OrderDate, body.ContractId), ct);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdOrder(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteOrder(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageOrders(body.Request.Search) { GrpcReq = body.Request }, ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] OrderListBody? body, CancellationToken ct) =>
            Send(new GetAllOrder(RealId(body?.AccountId), RealId(body?.OpportunityId), TrimOrNull(body?.Status)), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }

    public sealed record OrderLineBody(Guid? Id, Guid? OrderId, Guid? PricebookEntryId, decimal? Quantity, decimal? UnitPrice, decimal? Discount);

    public sealed record OrderLineListBody(Guid? OrderId);

    /// <summary>An order's lines (Draft orders only): <c>OrderLineItems/v1</c> POST, PUT, <c>/{id}</c> DELETE, <c>/GetAll</c> and <c>/all</c> { orderId }.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/OrderLineItems/v1")]
    public class OrderLineItemRestEndpoints : RestControllerBase
    {
        public OrderLineItemRestEndpoints(ILogger<OrderLineItemRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] OrderLineBody body, CancellationToken ct) =>
            Send(new CreateOrderLineItem(body.OrderId ?? Guid.Empty, body.PricebookEntryId ?? Guid.Empty, body.Quantity ?? 0, body.UnitPrice,
                body.Discount ?? 0), ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] OrderLineBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the order line to change."));
            if (body.Quantity is not { } quantity || body.UnitPrice is not { } price)
                return System.Threading.Tasks.Task.FromResult(Invalid("Quantity", "Give the line's quantity and unit price."));
            return Send(new UpdateOrderLineItem(id, quantity, price, body.Discount ?? 0), ct);
        }

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteOrderLineItem(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] OrderLineListBody body, CancellationToken ct) =>
            RealId(body.OrderId) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("OrderId", "Name the order whose lines to list."))
                : Send(new GetAllOrderLineItem(id), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
