using CRM.Quote.Features.CreatingQuote.V1;
using CRM.Quote.Features.DeletingQuote.V1;
using CRM.Quote.Features.GettingAllQuote.V1;
using CRM.Quote.Features.GettingByIdQuote.V1;
using CRM.Quote.Features.GettingPageQuote.V1;
using CRM.Quote.Features.SyncingQuote.V1;
using CRM.Quote.Features.UpdatingQuote.V1;
using CRM.QuoteLineItem.Features.CreatingQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.DeletingQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.GettingAllQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.GettingByIdQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.UpdatingQuoteLineItem.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Quote
{
    public sealed record QuoteBody(Guid? Id, string? Name, Guid? OpportunityId, string? Status, DateTime? ExpirationDate, string? Description);

    public sealed record QuoteListBody(Guid? OpportunityId);

    /// <summary>
    /// Quotes: <c>Quotes/v1</c> POST, PUT, <c>/{id}</c> GET and DELETE, <c>/page</c> (names, totals), <c>/GetAll</c> and
    /// <c>/all</c> { opportunityId }, <c>/SyncQuote</c> { id } (the deal's synced quote: its products become the quote's lines).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Quotes/v1")]
    public class QuoteRestEndpoints : RestControllerBase
    {
        public QuoteRestEndpoints(ILogger<QuoteRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] QuoteBody body, CancellationToken ct) =>
            Send(new CreateQuote(body.Name?.Trim() ?? "", body.OpportunityId ?? Guid.Empty, string.IsNullOrWhiteSpace(body.Status) ? "Draft" : body.Status!,
                body.ExpirationDate, TrimOrNull(body.Description)), ct);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] QuoteBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the quote to change.");
            var stored = await Mediator.Send(new GetByIdQuote(id), ct);
            return await Send(new UpdateQuote(id,
                string.IsNullOrWhiteSpace(body.Name) ? stored.Name : body.Name.Trim(),
                string.IsNullOrWhiteSpace(body.Status) ? stored.Status : body.Status!,
                body.ExpirationDate,
                body.Description is null ? stored.Description : TrimOrNull(body.Description)), ct);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdQuote(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteQuote(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageQuotes(body.Request.Search) { GrpcReq = body.Request }, ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] QuoteListBody? body, CancellationToken ct) =>
            Send(new GetAllQuote(RealId(body?.OpportunityId)), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));

        [HttpPost("SyncQuote")]
        public System.Threading.Tasks.Task<IResult> Sync(string __tenant__, [FromBody] QuoteBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the quote to sync."))
                : Send(new SyncQuote(id), ct);
    }

    public sealed record QuoteLineBody(Guid? Id, Guid? QuoteId, Guid? PricebookEntryId, decimal? Quantity, decimal? UnitPrice, decimal? Discount);

    public sealed record QuoteLineListBody(Guid? QuoteId);

    /// <summary>A quote's lines: <c>QuoteLineItems/v1</c> POST, PUT, <c>/{id}</c> GET and DELETE, <c>/GetAll</c> and <c>/all</c> { quoteId }.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/QuoteLineItems/v1")]
    public class QuoteLineItemRestEndpoints : RestControllerBase
    {
        public QuoteLineItemRestEndpoints(ILogger<QuoteLineItemRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] QuoteLineBody body, CancellationToken ct) =>
            Send(new CreateQuoteLineItem(body.QuoteId ?? Guid.Empty, body.PricebookEntryId ?? Guid.Empty, body.Quantity ?? 0, body.UnitPrice,
                body.Discount ?? 0), ct);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] QuoteLineBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the quote line to change.");
            var stored = await Mediator.Send(new GetByIdQuoteLineItem(id), ct);
            return await Send(new UpdateQuoteLineItem(id, body.Quantity ?? stored.Quantity, body.UnitPrice ?? stored.UnitPrice,
                body.Discount ?? stored.Discount), ct);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdQuoteLineItem(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteQuoteLineItem(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] QuoteLineListBody body, CancellationToken ct) =>
            RealId(body.QuoteId) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("QuoteId", "Name the quote whose lines to list."))
                : Send(new GetAllQuoteLineItem(id), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
