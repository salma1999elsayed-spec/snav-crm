using CRM.Catalog.Features.CreatingCatalog.V1;
using CRM.Catalog.Features.DeletingCatalog.V1;
using CRM.Catalog.Features.GettingAllCatalog.V1;
using CRM.Catalog.Features.GettingByIdCatalog.V1;
using CRM.Catalog.Features.GettingPageCatalog.V1;
using CRM.Catalog.Features.UpdatingCatalog.V1;
using CRM.Category.Features.CreatingCategory.V1;
using CRM.Category.Features.DeletingCategory.V1;
using CRM.Category.Features.GettingAllCategory.V1;
using CRM.Category.Features.GettingByIdCategory.V1;
using CRM.Category.Features.GettingPageCategory.V1;
using CRM.Category.Features.UpdatingCategory.V1;
using CRM.ProductCategory.Features.AddingProductCategory.V1;
using CRM.ProductCategory.Features.DeletingProductCategory.V1;
using CRM.ProductCategory.Features.GettingAllProductCategory.V1;
using CRM.ProductCategory.Features.GettingPageProductCategory.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Catalog
{
    public sealed record CatalogBody(Guid? Id, string? Name, string? Description, bool? IsActive, int? SortOrder, DateTime? EffectiveStartDate,
        DateTime? EffectiveEndDate, bool? ClearEffectiveDates);

    /// <summary>Product catalogs: <c>Catalogs/v1</c> POST, PUT, <c>/{id}</c> GET (with its category count) and DELETE, <c>/page</c>, <c>/all</c>.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Catalogs/v1")]
    public class CatalogRestEndpoints : RestControllerBase
    {
        public CatalogRestEndpoints(ILogger<CatalogRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CatalogBody body, CancellationToken ct) =>
            Send(new CreateCatalog(body.Name?.Trim() ?? "", TrimOrNull(body.Description), body.IsActive ?? true, body.SortOrder,
                body.EffectiveStartDate, body.EffectiveEndDate), ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] CatalogBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the catalog to change."))
                : Send(new UpdateCatalog(id, body.Name?.Trim() ?? "", body.Description, body.IsActive, body.SortOrder, body.EffectiveStartDate,
                    body.EffectiveEndDate, body.ClearEffectiveDates ?? false), ct);

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdCatalog(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteCatalog(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageCatalog(body.Request.Search ?? "") { grpcReq = body.Request }, ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllCatalog(body?.Flag("IsActive")), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }

    /// <summary>A category; <c>parentCategoryId</c> "" (null) is a top-level one.</summary>
    public sealed record CategoryBody(Guid? Id, string? Name, string? Description, Guid? CatalogId, Guid? ParentCategoryId, bool? IsActive, int? SortOrder);

    /// <summary>
    /// Categories: <c>Categories/v1</c> POST, PUT, <c>/{id}</c> GET (with its product and subcategory counts) and DELETE,
    /// <c>/page</c>, <c>/all</c> (filters CatalogId, IsActive).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Categories/v1")]
    public class CategoryRestEndpoints : RestControllerBase
    {
        public CategoryRestEndpoints(ILogger<CategoryRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CategoryBody body, CancellationToken ct) =>
            Send(new CreateCategory(body.Name?.Trim() ?? "", TrimOrNull(body.Description), body.CatalogId ?? Guid.Empty, RealId(body.ParentCategoryId),
                body.IsActive ?? true, body.SortOrder), ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] CategoryBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the category to change."))
                : Send(new UpdateCategory(id, body.Name?.Trim() ?? "", body.Description, body.CatalogId ?? Guid.Empty, RealId(body.ParentCategoryId),
                    body.IsActive, body.SortOrder), ct);

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdCategory(id), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteCategory(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageCategory(null, body.Request.Search ?? "") { grpcReq = body.Request }, ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllCategory(body?.Id("CatalogId"), body?.Flag("IsActive")), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }

    public sealed record ProductCategoryBody(Guid? ProductId, Guid? CategoryId);

    /// <summary>A product in a category: <c>ProductCategories/v1</c> POST, <c>/{id}</c> DELETE, <c>/page</c>, <c>/all</c> (filters ProductId, CategoryId).</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/ProductCategories/v1")]
    public class ProductCategoryRestEndpoints : RestControllerBase
    {
        public ProductCategoryRestEndpoints(ILogger<ProductCategoryRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] ProductCategoryBody body, CancellationToken ct) =>
            Send(new AddProductCategory(body.ProductId ?? Guid.Empty, body.CategoryId ?? Guid.Empty), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteProductCategory(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageProductCategories(body.Request), ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllProductCategory(body?.Id("ProductId"), body?.Id("CategoryId")), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
