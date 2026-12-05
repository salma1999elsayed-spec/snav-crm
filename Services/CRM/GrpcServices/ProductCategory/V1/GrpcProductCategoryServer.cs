using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.ProductCategory.V1
{
    using App.Grpc.Protobuf.CRM.ProductCategory.v1;
    using App.Grpc.Protobuf.CRM.ProductCategory.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.ProductCategory;
    using CRM.ProductCategory.Features.AddingProductCategory.V1;
    using CRM.ProductCategory.Features.DeletingProductCategory.V1;
    using CRM.ProductCategory.Features.GettingAllProductCategory.V1;

    public class GrpcProductCategoryServer : CRMProductCategories.CRMProductCategoriesBase
    {
        private readonly ILogger<GrpcProductCategoryServer> _logger;
        private readonly IMediator _mediator;

        public GrpcProductCategoryServer(ILogger<GrpcProductCategoryServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static ProductCategoryResponse ToResponse(ProductCategoryResult x) => new()
        {
            Id = x.Id.ToString(),
            ProductId = x.ProductId.ToString(),
            ProductName = x.ProductName,
            CategoryId = x.CategoryId.ToString(),
            CategoryName = x.CategoryName,
            CatalogId = x.CatalogId?.ToString(),
            CatalogName = x.CatalogName,
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcProductCategoryServer), action, ex, context, errors, setStatus, setTitle);

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<ProductCategoryPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new ProductCategoryPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.ProductCategory.Features.GettingPageProductCategory.V1.GetPageProductCategories(request));
                res.Data = new ProductCategoryPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(ToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcProductCategoryServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<ProductCategoryListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ProductCategoryListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var result = await _mediator.Send(new GetAllProductCategory(
                    ProductId: GrpcErrors.GuidFilter(r.Filters, "ProductId"),
                    CategoryId: GrpcErrors.GuidFilter(r.Filters, "CategoryId")));
                result.ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ProductCategoryResDtoMessage> Add(CreateProductCategoryRequest r, ServerCallContext context)
        {
            var res = new ProductCategoryResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new AddProductCategory(
                    ProductId: r.ProductId.String_To_guid_OrNull() ?? throw new BuildingBlocks.Exceptions.ValidationException("ProductId is required."),
                    CategoryId: r.CategoryId.String_To_guid_OrNull() ?? throw new BuildingBlocks.Exceptions.ValidationException("CategoryId is required.")));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteProductCategory(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
