using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.Product.V1
{
    using App.Grpc.Protobuf.CRM.Product.v1;
    using App.Grpc.Protobuf.CRM.Product.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.Product;
    using CRM.Product.Features.CreatingProduct.V1;
    using CRM.Product.Features.DeletingProduct.V1;
    using CRM.Product.Features.GettingAllProduct.V1;
    using CRM.Product.Features.GettingByIdProduct.V1;
    using CRM.Product.Features.GettingPageProduct.V1;
    using CRM.Product.Features.UpdatingProduct.V1;

    public class GrpcProductServer : CRMProducts.CRMProductsBase
    {
        private readonly ILogger<GrpcProductServer> _logger;
        private readonly IMediator _mediator;

        public GrpcProductServer(ILogger<GrpcProductServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static ProductResponse ToResponse(ProductResult x) => new()
        {
            Id = x.Id.ToString(),
            Name = x.Name,
            Code = x.Code,
            Sku = x.Sku,
            ProductFamily = x.ProductFamily,
            Description = x.Description,
            ArabicDescription = x.ArabicDescription,
            IsActive = x.IsActive,
        };

        private static CommonLookupResDto ToLookup(ProductResult x) => new() { Id = x.Id.ToString(), Text = x.Name };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcProductServer), action, ex, context, errors, setStatus, setTitle);

        // ── reads ────────────────────────────────────────────────────────────────

        public override async Task<ProductResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new ProductResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdProduct(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try { res.Data = ToLookup(await _mediator.Send(new GetByIdProduct(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ProductListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ProductListResDtoMessage() { Status = 200, Data = new() };
            try { (await _mediator.Send(new GetAllProduct(ActiveOnly: null))).ForEach(x => res.Data.Items.Add(ToResponse(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ProductListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new ProductListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllProduct(ActiveOnly: null))).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try { (await _mediator.Send(new GetAllProduct(ActiveOnly: null))).ForEach(x => res.Data.Items.Add(ToLookup(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllProduct(ActiveOnly: null))).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ProductPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new ProductPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageProduct(r.Search ?? "") { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetPage), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupPageResDtoMessage> LookupGetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageProduct(r.Search ?? "") { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetPage), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── writes ───────────────────────────────────────────────────────────────

        public override async Task<ProductResDtoMessage> Add(CreateProductRequest r, ServerCallContext context)
        {
            var res = new ProductResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CreateProduct(
                    Code: GrpcErrors.EmptyToNull(r.Code),
                    Name: (r.Name ?? "").Trim(),
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    ArabicDescription: GrpcErrors.EmptyToNull(r.ArabicDescription),
                    ProductFamily: GrpcErrors.EmptyToNull(r.ProductFamily),
                    IsActive: r.IsActive ?? true,
                    Sku: GrpcErrors.EmptyToNull(r.Sku)));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ProductResDtoMessage> Update(UpdateProductRequest r, ServerCallContext context)
        {
            var res = new ProductResDtoMessage() { Status = 200 };
            try
            {
                var id = GrpcErrors.ParseId(r.Id);
                var isActive = r.IsActive ?? (await _mediator.Send(new GetByIdProduct(id))).IsActive;
                var result = await _mediator.Send(new UpdateProduct(
                    Id: id,
                    Code: GrpcErrors.EmptyToNull(r.Code),
                    Name: (r.Name ?? "").Trim(),
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    ArabicDescription: GrpcErrors.EmptyToNull(r.ArabicDescription),
                    ProductFamily: GrpcErrors.EmptyToNull(r.ProductFamily),
                    IsActive: isActive,
                    // "" clears the SKU (proto3 cannot tell unset from empty for a plain string).
                    Sku: r.Sku ?? ""));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteProduct(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
