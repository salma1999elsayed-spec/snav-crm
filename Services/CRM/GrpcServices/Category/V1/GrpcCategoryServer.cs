using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.Category.V1
{
    using App.Grpc.Protobuf.CRM.Category.v1;
    using App.Grpc.Protobuf.CRM.Category.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.Category;
    using CRM.Category.Features.CreatingCategory.V1;
    using CRM.Category.Features.DeletingCategory.V1;
    using CRM.Category.Features.GettingAllCategory.V1;
    using CRM.Category.Features.GettingByIdCategory.V1;
    using CRM.Category.Features.GettingPageCategory.V1;
    using CRM.Category.Features.UpdatingCategory.V1;

    public class GrpcCategoryServer : CRMCategories.CRMCategoriesBase
    {
        private readonly ILogger<GrpcCategoryServer> _logger;
        private readonly IMediator _mediator;

        public GrpcCategoryServer(ILogger<GrpcCategoryServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static CategoryResponse ToResponse(CategoryResult x) => new()
        {
            Id = x.Id.ToString(),
            Name = x.Name,
            Description = x.Description,
            CatalogId = x.CatalogId.ToString(),
            CatalogName = x.CatalogName,
            ParentCategoryId = x.ParentCategoryId?.ToString(),
            ParentCategoryName = x.ParentCategoryName,
            IsActive = x.IsActive,
            ProductCount = x.ProductCount,
            SubCategoryCount = x.SubCategoryCount,
        };

        private static CommonLookupResDto ToLookup(CategoryResult x) => new() { Id = x.Id.ToString(), Text = x.Name };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcCategoryServer), action, ex, context, errors, setStatus, setTitle);

        // ── reads ────────────────────────────────────────────────────────────────

        public override async Task<CategoryResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CategoryResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdCategory(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try { res.Data = ToLookup(await _mediator.Send(new GetByIdCategory(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CategoryListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CategoryListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var catalogId = GrpcErrors.GuidFilter(r.Filters, "CatalogId");
                (await _mediator.Send(new GetAllCategory(CatalogId: catalogId))).ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CategoryListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CategoryListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllCategory())).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var catalogId = GrpcErrors.GuidFilter(r.Filters, "CatalogId");
                (await _mediator.Send(new GetAllCategory(CatalogId: catalogId))).ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllCategory())).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CategoryPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CategoryPageResDtoMessage() { Status = 200 };
            try
            {
                var catalogId = GrpcErrors.GuidFilter(r.Filters, "CatalogId");
                var result = await _mediator.Send(new GetPageCategory(catalogId, r.Search ?? "") { grpcReq = r });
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
                var catalogId = GrpcErrors.GuidFilter(r.Filters, "CatalogId");
                var result = await _mediator.Send(new GetPageCategory(catalogId, r.Search ?? "") { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetPage), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── writes ───────────────────────────────────────────────────────────────

        public override async Task<CategoryResDtoMessage> Add(CreateCategoryRequest r, ServerCallContext context)
        {
            var res = new CategoryResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CreateCategory(
                    Name: r.Name ?? "",
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    CatalogId: r.CatalogId.String_To_guid_OrNull() ?? Guid.Empty,
                    ParentCategoryId: r.ParentCategoryId.String_To_guid_OrNull(),
                    IsActive: r.IsActive ?? true));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CategoryResDtoMessage> Update(UpdateCategoryRequest r, ServerCallContext context)
        {
            var res = new CategoryResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new UpdateCategory(
                    Id: GrpcErrors.ParseId(r.Id),
                    Name: r.Name ?? "",
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    CatalogId: r.CatalogId.String_To_guid_OrNull() ?? Guid.Empty,
                    ParentCategoryId: r.ParentCategoryId.String_To_guid_OrNull(),
                    IsActive: r.IsActive));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteCategory(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
