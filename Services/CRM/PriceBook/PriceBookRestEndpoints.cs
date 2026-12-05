using CRM.PriceBook.Features.CreatingPriceBook.V1;
using CRM.PriceBook.Features.DeletingPriceBook.V1;
using CRM.PriceBook.Features.GettingAllPriceBook.V1;
using CRM.PriceBook.Features.GettingByIdPriceBook.V1;
using CRM.PriceBook.Features.UpdatingPriceBook.V1;
using CRM.PricebookEntry;
using CRM.PricebookEntry.Features.CreatingPricebookEntry.V1;
using CRM.PricebookEntry.Features.DeletingPricebookEntry.V1;
using CRM.PricebookEntry.Features.GettingAllPricebookEntry.V1;
using CRM.PricebookEntry.Features.GettingByIdPricebookEntry.V1;
using CRM.PricebookEntry.Features.GettingPagePricebookEntry.V1;
using CRM.PricebookEntry.Features.UpdatingPricebookEntry.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.PriceBook
{
    /// <summary>A price book as the screens send it; on an edit a field left out (null) keeps the stored value.</summary>
    public sealed record PriceBookBody(Guid? Id, string? Name, string? Code, string? Currency, string? Description, DateTime? ValidFrom,
        DateTime? ValidTo, bool? IsActive, bool? IsStandard);

    /// <summary>
    /// Price books: <c>PriceBooks/v1</c> POST, PUT, <c>/{id}</c> GET and DELETE (with its entries), <c>/all</c> POST.
    /// <c>/page</c> is GetPagePriceBookEndpoint.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/PriceBooks/v1")]
    public class PriceBookRestEndpoints : RestControllerBase
    {
        public PriceBookRestEndpoints(ILogger<PriceBookRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] PriceBookBody body, CancellationToken ct) =>
            Send(new CreatePriceBook(TrimOrNull(body.Code), body.Name?.Trim() ?? "", TrimOrNull(body.Currency), body.IsActive ?? true,
                body.IsStandard ?? false, TrimOrNull(body.Description), body.ValidFrom, body.ValidTo), ct);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] PriceBookBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the price book to change.");
            var stored = await Mediator.Send(new GetByIdPriceBook(id), ct);
            return await Send(new UpdatePriceBook(id,
                body.Code is null ? stored.Code : TrimOrNull(body.Code),
                body.Name is null ? stored.Name : body.Name.Trim(),
                body.Currency is null ? stored.Currency : TrimOrNull(body.Currency),
                body.IsActive ?? stored.IsActive,
                body.IsStandard ?? stored.IsStandard,
                body.Description, body.ValidFrom, body.ValidTo), ct);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new GetByIdPriceBook(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeletePriceBook(id), ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllPriceBook(body?.Flag("IsActive")), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }

    /// <summary>A price book entry as the screens send it.</summary>
    public sealed record PricebookEntryBody(Guid? Id, Guid? PriceBookId, Guid? ProductId, decimal? ListPrice, bool? IsActive, bool? UseStandardPrice);

    /// <summary>A price book entry with its product's name and code, flat, as the screens read it.</summary>
    public sealed record PricebookEntryRow(Guid Id, Guid PriceBookId, Guid ProductId, decimal ListPrice, bool IsActive, bool UseStandardPrice,
        string? ProductName, string? ProductCode, string? ProductFamily)
    {
        public static PricebookEntryRow From(PricebookEntryResult e) => new(e.Id, e.PriceBookId, e.ProductId, e.ListPrice, e.IsActive,
            e.UseStandardPrice, e.Product?.Name, e.Product?.Code, e.Product?.ProductFamily);
    }

    /// <summary>
    /// Price book entries: <c>PricebookEntries/v1</c> POST, PUT, <c>/{id}</c> GET and DELETE, <c>/page</c> and <c>/all</c>
    /// POST (filters PriceBookId, ProductId, IsActive).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/PricebookEntries/v1")]
    public class PricebookEntryRestEndpoints : RestControllerBase
    {
        public PricebookEntryRestEndpoints(ILogger<PricebookEntryRestEndpoints> logger) : base(logger) { }

        private static System.Threading.Tasks.Task<object?> Row(PricebookEntryResult e) =>
            System.Threading.Tasks.Task.FromResult<object?>(PricebookEntryRow.From(e));

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] PricebookEntryBody body, CancellationToken ct) =>
            Send(new CreatePricebookEntry(body.PriceBookId ?? Guid.Empty, body.ProductId ?? Guid.Empty, body.ListPrice ?? 0, body.IsActive ?? true,
                body.UseStandardPrice ?? false), ct, Row);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] PricebookEntryBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the price book entry to change.");
            var stored = await Mediator.Send(new GetByIdPricebookEntry(id), ct);
            return await Send(new UpdatePricebookEntry(id, body.ListPrice ?? stored.ListPrice, body.IsActive ?? stored.IsActive, body.UseStandardPrice),
                ct, Row);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new GetByIdPricebookEntry(id), ct, Row);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeletePricebookEntry(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPagePricebookEntries(body.Request), ct, page => System.Threading.Tasks.Task.FromResult<object?>(
                new { items = page.Items.Select(PricebookEntryRow.From).ToList(), pageInfo = page.PageInfo }));

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllPricebookEntry(body?.Id("PriceBookId"), body?.Flag("IsActive"), body?.Id("ProductId")), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows.Select(PricebookEntryRow.From).ToList() }));
    }
}
