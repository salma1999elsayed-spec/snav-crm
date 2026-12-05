using CRM.OpportunityProduct.Features.CreatingOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.DeletingOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.GettingAllOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.GettingByIdOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.GettingPageOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.UpdatingOpportunityProduct.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.OpportunityProduct
{
    /// <summary>A deal's product line. UnitPrice left out on a create takes the entry's list price.</summary>
    public sealed record OpportunityProductBody(Guid? Id, Guid? OpportunityId, Guid? PricebookEntryId, decimal? Quantity, decimal? UnitPrice,
        decimal? Discount, string? Description);

    public sealed record OpportunityProductListBody(Guid? OpportunityId);

    /// <summary>
    /// A deal's products: <c>OpportunityProducts/v1</c> POST, PUT, <c>/{id}</c> GET and DELETE, <c>/page</c>, <c>/GetAll</c>
    /// and <c>/all</c> { opportunityId }. The handlers re-total the deal's amount.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/OpportunityProducts/v1")]
    public class OpportunityProductRestEndpoints : RestControllerBase
    {
        public OpportunityProductRestEndpoints(ILogger<OpportunityProductRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] OpportunityProductBody body, CancellationToken ct) =>
            Send(new CreateOpportunityProduct(body.OpportunityId ?? Guid.Empty, body.PricebookEntryId ?? Guid.Empty, body.Quantity ?? 0,
                body.UnitPrice, body.Discount ?? 0, TrimOrNull(body.Description)), ct);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] OpportunityProductBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the deal product to change.");
            var stored = await Mediator.Send(new GetByIdOpportunityProduct(id), ct);
            return await Send(new UpdateOpportunityProduct(id, body.Quantity ?? stored.Quantity, body.UnitPrice ?? stored.UnitPrice,
                body.Discount ?? stored.Discount, body.Description is null ? stored.Description : TrimOrNull(body.Description)), ct);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new GetByIdOpportunityProduct(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteOpportunityProduct(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageOpportunityProducts(body.Request), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] OpportunityProductListBody body, CancellationToken ct) =>
            RealId(body.OpportunityId) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("OpportunityId", "Name the opportunity whose products to list."))
                : Send(new GetAllOpportunityProduct(id), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
