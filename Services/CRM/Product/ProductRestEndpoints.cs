using CRM.Product.Features.CreatingProduct.V1;
using CRM.Product.Features.DeletingProduct.V1;
using CRM.Product.Features.GettingAllProduct.V1;
using CRM.Product.Features.GettingByIdProduct.V1;
using CRM.Product.Features.GettingPageProduct.V1;
using CRM.Product.Features.UpdatingProduct.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Product
{
    /// <summary>
    /// A product as the screens send it. A blank code or SKU is none (the code is unique in the workspace when set);
    /// on an edit, a field left out (null) keeps the stored value.
    /// </summary>
    public sealed record ProductBody(Guid? Id, string? Name, string? Code, string? Sku, string? ProductFamily, string? Description,
        string? ArabicDescription, bool? IsActive);

    /// <summary>
    /// Products: <c>Products/v1</c> POST (create), PUT (edit), <c>/{id}</c> GET and DELETE, <c>/page</c> and <c>/all</c> POST.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Products/v1")]
    public class ProductRestEndpoints : RestControllerBase
    {
        public ProductRestEndpoints(ILogger<ProductRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] ProductBody body, CancellationToken ct) =>
            Send(new CreateProduct(TrimOrNull(body.Code), body.Name?.Trim() ?? "", TrimOrNull(body.Description), TrimOrNull(body.ArabicDescription),
                TrimOrNull(body.ProductFamily), body.IsActive ?? true, TrimOrNull(body.Sku)), ct);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] ProductBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the product to change.");
            var stored = await Mediator.Send(new GetByIdProduct(id), ct);
            return await Send(new UpdateProduct(id,
                body.Code is null ? stored.Code : TrimOrNull(body.Code),
                body.Name is null ? stored.Name : body.Name.Trim(),
                body.Description is null ? stored.Description : TrimOrNull(body.Description),
                body.ArabicDescription is null ? stored.ArabicDescription : TrimOrNull(body.ArabicDescription),
                body.ProductFamily is null ? stored.ProductFamily : TrimOrNull(body.ProductFamily),
                body.IsActive ?? stored.IsActive,
                body.Sku), ct);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new GetByIdProduct(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteProduct(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageProduct(body.Request.Search ?? "") { grpcReq = body.Request }, ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllProduct(body?.Flag("IsActive")), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
