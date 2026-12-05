using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.Industry.V1
{
    using App.Grpc.Protobuf.CRM.Industry.v1;
    using App.Grpc.Protobuf.CRM.Industry.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.Industry;
    using CRM.Industry.Features.CreatingIndustry.V1;
    using CRM.Industry.Features.DeletingIndustry.V1;
    using CRM.Industry.Features.GettingAllIndustry.V1;
    using CRM.Industry.Features.GettingByIdIndustry.V1;
    using CRM.Industry.Features.UpdatingIndustry.V1;

    /// <summary>
    /// The Industry lookup over gRPC, for the Account form's dropdown and its admin list. The REST
    /// endpoints already existed; the gateway only reaches the service over gRPC.
    /// </summary>
    public class GrpcIndustryServer : CRMIndustries.CRMIndustriesBase
    {
        private readonly ILogger<GrpcIndustryServer> _logger;
        private readonly IMediator _mediator;

        public GrpcIndustryServer(ILogger<GrpcIndustryServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static IndustryResponse ToResponse(IndustryResult x) => new()
        {
            Id = x.Id.ToString(),
            Code = x.Code,
            Description = x.Description,
            ArabicDescription = x.ArabicDescription,
        };

        private static CommonLookupResDto ToLookup(IndustryResult x) => new() { Id = x.Id.ToString(), Text = x.Description ?? x.Code ?? "" };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcIndustryServer), action, ex, context, errors, setStatus, setTitle);

        /// <summary>The whole list, narrowed by the request's search text when it has one.</summary>
        private async Task<List<IndustryResult>> All(string? search = null)
        {
            var items = await _mediator.Send(new GetAllIndustry());
            if (string.IsNullOrWhiteSpace(search)) { return items; }
            var s = search.Trim();
            return items.Where(x => (x.Description ?? "").Contains(s, StringComparison.OrdinalIgnoreCase)
                || (x.Code ?? "").Contains(s, StringComparison.OrdinalIgnoreCase)
                || (x.ArabicDescription ?? "").Contains(s, StringComparison.OrdinalIgnoreCase)).ToList();
        }

        private static HashSet<Guid> Ids(CommonActionByIdsReqDto r) =>
            r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();

        // ── reads ────────────────────────────────────────────────────────────────

        public override async Task<IndustryResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new IndustryResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdIndustry(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try { res.Data = ToLookup(await _mediator.Send(new GetByIdIndustry(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<IndustryListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new IndustryListResDtoMessage() { Status = 200, Data = new() };
            try { (await All(r.Search)).ForEach(x => res.Data.Items.Add(ToResponse(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try { (await All(r.Search)).ForEach(x => res.Data.Items.Add(ToLookup(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<IndustryListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new IndustryListResDtoMessage() { Status = 200, Data = new() };
            try { var ids = Ids(r); (await All()).Where(x => ids.Contains(x.Id)).ToList().ForEach(x => res.Data.Items.Add(ToResponse(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200, Data = new() };
            try { var ids = Ids(r); (await All()).Where(x => ids.Contains(x.Id)).ToList().ForEach(x => res.Data.Items.Add(ToLookup(x))); }
            catch (Exception ex) { Fail(ex, context, nameof(LookupGetAllByIds), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── writes ───────────────────────────────────────────────────────────────

        public override async Task<IndustryResDtoMessage> Add(CreateIndustryRequest r, ServerCallContext context)
        {
            var res = new IndustryResDtoMessage() { Status = 200 };
            try
            {
                res.Data = ToResponse(await _mediator.Send(new CreateIndustry(
                    GrpcErrors.EmptyToNull(r.Code), GrpcErrors.EmptyToNull(r.Description), GrpcErrors.EmptyToNull(r.ArabicDescription))));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<IndustryResDtoMessage> Update(UpdateIndustryRequest r, ServerCallContext context)
        {
            var res = new IndustryResDtoMessage() { Status = 200 };
            try
            {
                res.Data = ToResponse(await _mediator.Send(new UpdateIndustry(GrpcErrors.ParseId(r.Id),
                    GrpcErrors.EmptyToNull(r.Code), GrpcErrors.EmptyToNull(r.Description), GrpcErrors.EmptyToNull(r.ArabicDescription))));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteIndustry(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
