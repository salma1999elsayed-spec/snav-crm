using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.PriceBook.V1
{
    using App.Grpc.Protobuf.CRM.PriceBook.v1;
    using App.Grpc.Protobuf.CRM.PriceBook.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.UtilsExtensions;
    using CRM.PriceBook;
    using CRM.PriceBook.Features.CreatingPriceBook.V1;
    using CRM.PriceBook.Features.DeletingPriceBook.V1;
    using CRM.PriceBook.Features.GettingAllPriceBook.V1;
    using CRM.PriceBook.Features.GettingByIdPriceBook.V1;
    using CRM.PriceBook.Features.GettingPagePriceBook.V1;
    using CRM.PriceBook.Features.UpdatingPriceBook.V1;

    public class GrpcPriceBookServer : CRMPriceBooks.CRMPriceBooksBase
    {
        private readonly ILogger<GrpcPriceBookServer> _logger;
        private readonly IMediator _mediator;

        public GrpcPriceBookServer(ILogger<GrpcPriceBookServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static PriceBookResponse ToResponse(PriceBookResult x) => new()
        {
            Id = x.Id.ToString(),
            Name = x.Name,
            Description = x.Description,
            Code = x.Code,
            Currency = x.Currency,
            ValidFrom = x.ValidFrom?.ToProtobufTimestampForceUtc(),
            ValidTo = x.ValidTo?.ToProtobufTimestampForceUtc(),
            IsActive = x.IsActive,
            IsStandard = x.IsStandard,
        };

        private static CommonLookupResDto ToLookup(PriceBookResult x) => new() { Id = x.Id.ToString(), Text = x.Name };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcPriceBookServer), action, ex, context, errors, setStatus, setTitle);

        // ── reads ────────────────────────────────────────────────────────────────

        public override async Task<PriceBookResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new PriceBookResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdPriceBook(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try { res.Data = ToLookup(await _mediator.Send(new GetByIdPriceBook(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<PriceBookListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new PriceBookListResDtoMessage() { Status = 200, Data = new() };
            try { (await _mediator.Send(new GetAllPriceBook(ActiveOnly: null))).ForEach(x => res.Data.Items.Add(ToResponse(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<PriceBookListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new PriceBookListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllPriceBook(ActiveOnly: null))).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try { (await _mediator.Send(new GetAllPriceBook(ActiveOnly: null))).ForEach(x => res.Data.Items.Add(ToLookup(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                (await _mediator.Send(new GetAllPriceBook(ActiveOnly: null))).Where(x => ids.Contains(x.Id)).ToList()
                    .ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<PriceBookPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new PriceBookPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPagePriceBook(r.Search ?? "") { grpcReq = r });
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
                var result = await _mediator.Send(new GetPagePriceBook(r.Search ?? "") { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(x => res.Data.Items.Add(ToLookup(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetPage), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── writes ───────────────────────────────────────────────────────────────

        public override async Task<PriceBookResDtoMessage> Add(CreatePriceBookRequest r, ServerCallContext context)
        {
            var res = new PriceBookResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CreatePriceBook(
                    Code: GrpcErrors.EmptyToNull(r.Code),
                    Name: (r.Name ?? "").Trim(),
                    Currency: GrpcErrors.EmptyToNull(r.Currency),
                    IsActive: r.IsActive ?? true,
                    IsStandard: r.IsStandard,
                    Description: GrpcErrors.EmptyToNull(r.Description),
                    ValidFrom: r.ValidFrom?.ToDateTime(),
                    ValidTo: r.ValidTo?.ToDateTime()));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<PriceBookResDtoMessage> Update(UpdatePriceBookRequest r, ServerCallContext context)
        {
            var res = new PriceBookResDtoMessage() { Status = 200 };
            try
            {
                var id = GrpcErrors.ParseId(r.Id);
                var current = await _mediator.Send(new GetByIdPriceBook(id));
                var result = await _mediator.Send(new UpdatePriceBook(
                    Id: id,
                    Code: GrpcErrors.EmptyToNull(r.Code),
                    Name: (r.Name ?? "").Trim(),
                    Currency: GrpcErrors.EmptyToNull(r.Currency),
                    IsActive: r.IsActive ?? current.IsActive,
                    // Not on the request: the Standard flag cannot be changed here.
                    IsStandard: current.IsStandard,
                    Description: r.Description ?? "",
                    ValidFrom: r.ValidFrom?.ToDateTime(),
                    ValidTo: r.ValidTo?.ToDateTime()));
                res.Data = ToResponse(result);
            }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeletePriceBook(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
