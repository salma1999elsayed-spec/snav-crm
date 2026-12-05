using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.Catalog.V1
{
    using App.Grpc.Protobuf.CRM.Catalog.v1;
    using App.Grpc.Protobuf.CRM.Catalog.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.Catalog;
    using CRM.Catalog.Features.CreatingCatalog.V1;
    using CRM.Catalog.Features.DeletingCatalog.V1;
    using CRM.Catalog.Features.GettingAllCatalog.V1;
    using CRM.Catalog.Features.GettingByIdCatalog.V1;
    using CRM.Catalog.Features.GettingPageCatalog.V1;
    using CRM.Catalog.Features.UpdatingCatalog.V1;

    public class GrpcCatalogServer : CRMCatalogs.CRMCatalogsBase
    {
        private readonly ILogger<GrpcCatalogServer> _logger;
        private readonly IMediator _mediator;

        public GrpcCatalogServer(ILogger<GrpcCatalogServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static CatalogResponse ToResponse(CatalogResult x) => new()
        {
            Id = x.Id.ToString(),
            Name = x.Name,
            Description = x.Description,
            IsActive = x.IsActive,
            CategoryCount = x.CategoryCount,
        };

        private static CommonLookupResDto ToLookup(CatalogResult x) => new() { Id = x.Id.ToString(), Text = x.Name };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcCatalogServer), action, ex, context, errors, setStatus, setTitle);

        // ── reads ────────────────────────────────────────────────────────────────

        public override async Task<CatalogResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CatalogResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdCatalog(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try { res.Data = ToLookup(await _mediator.Send(new GetByIdCatalog(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CatalogListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CatalogListResDtoMessage() { Status = 200, Data = new() };
            try { (await _mediator.Send(new GetAllCatalog(ActiveOnly: null))).ForEach(x => res.Data.Items.Add(ToResponse(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CatalogListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CatalogListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllCatalog(ActiveOnly: null))).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try { (await _mediator.Send(new GetAllCatalog(ActiveOnly: null))).ForEach(x => res.Data.Items.Add(ToLookup(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllCatalog(ActiveOnly: null))).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CatalogPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CatalogPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageCatalog(r.Search ?? "") { grpcReq = r });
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
                var result = await _mediator.Send(new GetPageCatalog(r.Search ?? "") { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetPage), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── writes ───────────────────────────────────────────────────────────────

        public override async Task<CatalogResDtoMessage> Add(CreateCatalogRequest r, ServerCallContext context)
        {
            var res = new CatalogResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CreateCatalog(
                    Name: r.Name ?? "",
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    IsActive: r.IsActive ?? true));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CatalogResDtoMessage> Update(UpdateCatalogRequest r, ServerCallContext context)
        {
            var res = new CatalogResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new UpdateCatalog(
                    Id: GrpcErrors.ParseId(r.Id),
                    Name: r.Name ?? "",
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    IsActive: r.IsActive));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteCatalog(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
