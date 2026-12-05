using CRM.Invoice.Features.DeletingInvoice.V1;
using CRM.Invoice.Features.GeneratingInvoice.V1;
using CRM.Invoice.Features.GettingAllInvoice.V1;
using CRM.Invoice.Features.GettingByIdInvoice.V1;
using CRM.Invoice.Features.GettingPageInvoice.V1;
using CRM.Payment.Features.DeletingPayment.V1;
using CRM.Payment.Features.GettingAllPayment.V1;
using CRM.Payment.Features.GettingPagePayment.V1;
using CRM.Payment.Features.RecordingPayment.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Invoice
{
    public sealed record InvoiceListBody(Guid? AccountId, Guid? OrderId, Guid? OpportunityId, string? PaymentStatus);

    public sealed record GenerateInvoiceBody(Guid? OrderId, int? PaymentTermsDays, string? Notes);

    /// <summary>
    /// Invoices: <c>Invoices/v1/{id}</c> GET (with lines and payments) and DELETE, <c>/page</c>, <c>/GetAll</c> and <c>/all</c>
    /// { accountId, orderId, opportunityId, paymentStatus }, <c>/GenerateInvoice</c> { orderId } (bills an activated order in full).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Invoices/v1")]
    public class InvoiceRestEndpoints : RestControllerBase
    {
        public InvoiceRestEndpoints(ILogger<InvoiceRestEndpoints> logger) : base(logger) { }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdInvoice(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteInvoice(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageInvoices(body.Request.Search) { GrpcReq = body.Request }, ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] InvoiceListBody? body, CancellationToken ct) =>
            Send(new GetAllInvoice(RealId(body?.AccountId), RealId(body?.OrderId), RealId(body?.OpportunityId), TrimOrNull(body?.PaymentStatus)), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));

        [HttpPost("GenerateInvoice")]
        public System.Threading.Tasks.Task<IResult> Generate(string __tenant__, [FromBody] GenerateInvoiceBody body, CancellationToken ct) =>
            RealId(body.OrderId) is not { } orderId
                ? System.Threading.Tasks.Task.FromResult(Invalid("OrderId", "Name the order to invoice."))
                : Send(new GenerateInvoice(orderId, body.PaymentTermsDays, TrimOrNull(body.Notes)), ct);
    }

    public sealed record RecordPaymentBody(Guid? InvoiceId, decimal? Amount, DateTime? PaymentDate, string? Method, string? Reference);

    public sealed record PaymentListBody(Guid? InvoiceId, DateTime? From, DateTime? To);

    /// <summary>
    /// Payments: <c>Payments/v1/RecordPayment</c> (answers the invoice with its new balance and status), <c>/{id}</c> DELETE,
    /// <c>/page</c>, <c>/GetAll</c> and <c>/all</c> { invoiceId, from, to }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Payments/v1")]
    public class PaymentRestEndpoints : RestControllerBase
    {
        public PaymentRestEndpoints(ILogger<PaymentRestEndpoints> logger) : base(logger) { }

        [HttpPost("RecordPayment")]
        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Record(string __tenant__, [FromBody] RecordPaymentBody body, CancellationToken ct) =>
            Send(new RecordPayment(body.InvoiceId ?? Guid.Empty, body.Amount ?? 0, body.PaymentDate ?? DateTime.UtcNow, body.Method?.Trim() ?? "",
                TrimOrNull(body.Reference)), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeletePayment(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPagePayments(body.Request), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] PaymentListBody? body, CancellationToken ct) =>
            Send(new GetAllPayment(RealId(body?.InvoiceId), body?.From, body?.To), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
