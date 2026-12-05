using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.PricebookEntry.V1
{
    using App.Grpc.Protobuf.CRM.PricebookEntry.v1;
    using App.Grpc.Protobuf.CRM.PricebookEntry.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.PricebookEntry;
    using CRM.PricebookEntry.Features.CreatingPricebookEntry.V1;
    using CRM.PricebookEntry.Features.DeletingPricebookEntry.V1;
    using CRM.PricebookEntry.Features.GettingAllPricebookEntry.V1;
    using CRM.PricebookEntry.Features.GettingByIdPricebookEntry.V1;
    using CRM.PricebookEntry.Features.UpdatingPricebookEntry.V1;

    public class GrpcPricebookEntryServer : CRMPricebookEntries.CRMPricebookEntriesBase
    {
        private readonly ILogger<GrpcPricebookEntryServer> _logger;
        private readonly IMediator _mediator;

        public GrpcPricebookEntryServer(ILogger<GrpcPricebookEntryServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static PricebookEntryResponse ToResponse(PricebookEntryResult x) => new()
        {
            Id = x.Id.ToString(),
            PriceBookId = x.PriceBookId.ToString(),
            ProductId = x.ProductId.ToString(),
            ProductName = x.Product?.Name,
            ProductCode = x.Product?.Code,
            ListPrice = (double)x.ListPrice,
            IsActive = x.IsActive,
            UseStandardPrice = x.UseStandardPrice,
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcPricebookEntryServer), action, ex, context, errors, setStatus, setTitle);

        /// <summary>
        /// A write answers before the product is loaded onto the new row; read it back (saved by
        /// then) so the response carries the product's name and code like a read does.
        /// </summary>
        private async Task<PricebookEntryResult> WithProduct(PricebookEntryResult result) =>
            result.Product is not null ? result : await _mediator.Send(new GetByIdPricebookEntry(result.Id));

        public override async Task<PricebookEntryResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new PricebookEntryResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdPricebookEntry(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<PricebookEntryPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new PricebookEntryPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.PricebookEntry.Features.GettingPagePricebookEntry.V1.GetPagePricebookEntries(request));
                res.Data = new PricebookEntryPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(ToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcPricebookEntryServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<PricebookEntryListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new PricebookEntryListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var result = await _mediator.Send(new GetAllPricebookEntry(
                    PriceBookId: GrpcErrors.GuidFilter(r.Filters, "PriceBookId"),
                    ActiveOnly: null,
                    ProductId: GrpcErrors.GuidFilter(r.Filters, "ProductId")));
                result.ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<PricebookEntryResDtoMessage> Add(CreatePricebookEntryRequest r, ServerCallContext context)
        {
            var res = new PricebookEntryResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CreatePricebookEntry(
                    PriceBookId: r.PriceBookId.String_To_guid_OrNull() ?? throw new BuildingBlocks.Exceptions.ValidationException("PriceBookId is required."),
                    ProductId: r.ProductId.String_To_guid_OrNull() ?? throw new BuildingBlocks.Exceptions.ValidationException("ProductId is required."),
                    ListPrice: (decimal)r.ListPrice,
                    IsActive: r.IsActive ?? true,
                    UseStandardPrice: r.UseStandardPrice));
                res.Data = ToResponse(await WithProduct(result));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<PricebookEntryResDtoMessage> Update(UpdatePricebookEntryRequest r, ServerCallContext context)
        {
            var res = new PricebookEntryResDtoMessage() { Status = 200 };
            try
            {
                var id = GrpcErrors.ParseId(r.Id);
                var isActive = r.IsActive ?? (await _mediator.Send(new GetByIdPricebookEntry(id))).IsActive;
                var result = await _mediator.Send(new UpdatePricebookEntry(
                    Id: id,
                    ListPrice: (decimal)r.ListPrice,
                    IsActive: isActive,
                    UseStandardPrice: r.UseStandardPrice));
                res.Data = ToResponse(await WithProduct(result));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeletePricebookEntry(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
