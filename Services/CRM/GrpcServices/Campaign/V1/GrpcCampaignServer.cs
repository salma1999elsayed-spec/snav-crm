using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.Campaign.V1
{
    using App.Grpc.Protobuf.CRM.Campaign.v1;
    using App.Grpc.Protobuf.CRM.Campaign.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks;
    using BuildingBlocks.Exceptions;
    using CRM.Campaign.Features.CreatingCampaign.V1;
    using CRM.Campaign.Features.DeletingCampaign.V1;
    using CRM.Campaign.Features.GettingAllCampaign.V1;
    using CRM.Campaign.Features.GettingByIdCampaign.V1;
    using CRM.Campaign.Features.GettingCampaignRollups.V1;
    using CRM.Campaign.Features.GettingPageCampaign.V1;
    using CRM.Campaign.Features.UpdatingCampaign.V1;

    public class GrpcCampaignServer : CRMCampaigns.CRMCampaignsBase
    {
        private readonly ILogger<GrpcCampaignServer> _logger;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcCampaignServer(ILogger<GrpcCampaignServer> logger, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _mediator = mediator;
            _mapper = mapper;
        }

        // ── reads ────────────────────────────────────────────────────────────────

        public override async Task<CampaignResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CampaignResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid id))
                    throw new ValidationException("Id is invalid format " + r.Id);
                var result = await _mediator.Send(new GetByIdCampaign(id));
                res.Data = _mapper.Map<CampaignResponse>(result);
                await FillRollups(new[] { res.Data });
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(GetById), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid id))
                    throw new ValidationException("Id is invalid format " + r.Id);
                var result = await _mediator.Send(new GetByIdCampaign(id));
                res.Data = new CommonLookupResDto() { Id = result.Id.ToString(), Text = result.Name };
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(LookupGetById), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CampaignListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CampaignListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCampaign(ActiveOnly: null));
                res.Data = new();
                result.ForEach(item => res.Data.Items.Add(_mapper.Map<CampaignResponse>(item)));
                await FillRollups(res.Data.Items);
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(GetAll), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CampaignListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CampaignListResDtoMessage() { Status = 200 };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                var result = await _mediator.Send(new GetAllCampaign(ActiveOnly: null));
                res.Data = new();
                result.Where(c => ids.Contains(c.Id)).ToList()
                    .ForEach(item => res.Data.Items.Add(_mapper.Map<CampaignResponse>(item)));
                await FillRollups(res.Data.Items);
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(GetAllByIds), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCampaign(ActiveOnly: null));
                res.Data = new();
                result.ForEach(item => res.Data.Items.Add(new CommonLookupResDto() { Id = item.Id.ToString(), Text = item.Name }));
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(LookupGetAll), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                var ids = r.Ids.Where(i => Guid.TryParse(i, out _)).Select(Guid.Parse).ToHashSet();
                var result = await _mediator.Send(new GetAllCampaign(ActiveOnly: null));
                res.Data = new();
                result.Where(c => ids.Contains(c.Id)).ToList()
                    .ForEach(item => res.Data.Items.Add(new CommonLookupResDto() { Id = item.Id.ToString(), Text = item.Name }));
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(LookupGetAllByIds), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CampaignPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CampaignPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageCampaign(null, r.Search) { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(item => res.Data.Items.Add(_mapper.Map<CampaignResponse>(item)));
                await FillRollups(res.Data.Items);
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(GetPage), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommonLookupPageResDtoMessage> LookupGetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageCampaign(null, r.Search) { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                result.Items.ForEach(item => res.Data.Items.Add(new CommonLookupResDto() { Id = item.Id.ToString(), Text = item.Name }));
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(LookupGetPage), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── writes ───────────────────────────────────────────────────────────────

        public override async Task<CampaignResDtoMessage> Add(CreateCampaignRequest r, ServerCallContext context)
        {
            var res = new CampaignResDtoMessage() { Status = 200 };
            try
            {
                var req = new CreateCampaign(
                    Name: r.Name,
                    CampaignType: EmptyToNull(r.CampaignType),
                    Status: string.IsNullOrWhiteSpace(r.Status) ? "Planned" : r.Status,
                    StartDate: r.StartDate?.ToDateTime(),
                    EndDate: r.EndDate?.ToDateTime(),
                    Description: EmptyToNull(r.Description),
                    ParentCampaignId: r.ParentCampaignId.String_To_guid_OrNull(),
                    BudgetedCost: r.BudgetedCost != null ? (decimal?)(decimal)r.BudgetedCost.Value : null,
                    ActualCost: r.ActualCost != null ? (decimal?)(decimal)r.ActualCost.Value : null,
                    ExpectedRevenue: r.ExpectedRevenue != null ? (decimal?)(decimal)r.ExpectedRevenue.Value : null,
                    NumSent: r.NumSent != null ? (int?)r.NumSent.Value : null,
                    IsActive: r.IsActive);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<CampaignResponse>(result);
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(Add), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CampaignResDtoMessage> Update(UpdateCampaignRequest r, ServerCallContext context)
        {
            var res = new CampaignResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid id))
                    throw new ValidationException("Id is invalid format " + r.Id);
                var req = new UpdateCampaign(
                    Id: id,
                    Name: r.Name,
                    CampaignType: EmptyToNull(r.CampaignType),
                    Status: string.IsNullOrWhiteSpace(r.Status) ? "Planned" : r.Status,
                    StartDate: r.StartDate?.ToDateTime(),
                    EndDate: r.EndDate?.ToDateTime(),
                    Description: EmptyToNull(r.Description),
                    BudgetedCost: r.BudgetedCost != null ? (decimal?)(decimal)r.BudgetedCost.Value : null,
                    ActualCost: r.ActualCost != null ? (decimal?)(decimal)r.ActualCost.Value : null,
                    ExpectedRevenue: r.ExpectedRevenue != null ? (decimal?)(decimal)r.ExpectedRevenue.Value : null,
                    NumSent: r.NumSent != null ? (int?)r.NumSent.Value : null,
                    IsActive: r.IsActive,
                    // "" keeps the stored parent; the empty Guid removes it.
                    ParentCampaignId: r.ParentCampaignId.String_To_guid_OrNull() is { } parent && parent != Guid.Empty ? parent : null,
                    ClearParent: Guid.TryParse(r.ParentCampaignId, out var asked) && asked == Guid.Empty);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<CampaignResponse>(result);
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(Update), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid id))
                    throw new ValidationException("Id is invalid format " + r.Id);
                await _mediator.Send(new DeleteCampaign(id));
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(Delete), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // ── helpers ──────────────────────────────────────────────────────────────

        private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

        /// <summary>
        /// The member roll-ups (Leads, Converted Leads, Contacts, Responses) on each campaign read,
        /// counted from its members now: an add, a status change or a removal shows at once.
        /// </summary>
        private async System.Threading.Tasks.Task FillRollups(IEnumerable<CampaignResponse> campaigns)
        {
            var list = campaigns.ToList();
            var ids = list.Select(c => Guid.TryParse(c.Id, out var id) ? id : Guid.Empty).Where(id => id != Guid.Empty).ToList();
            if (ids.Count == 0) return;
            var rollups = await _mediator.Send(new GetCampaignRollups(ids));
            foreach (var campaign in list)
            {
                var rollup = Guid.TryParse(campaign.Id, out var id) && rollups.TryGetValue(id, out var found) ? found : CampaignMemberRollup.None;
                campaign.NumberOfLeads = rollup.NumberOfLeads;
                campaign.NumberOfConvertedLeads = rollup.NumberOfConvertedLeads;
                campaign.NumberOfContacts = rollup.NumberOfContacts;
                campaign.NumberOfResponses = rollup.NumberOfResponses;
            }
        }

        private void ApplyError(Google.Protobuf.Collections.MapField<string, string> errors, Exception ex,
            ServerCallContext context, string action, Action<int> setStatus, Action<string> setTitle)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCampaignServer), action,
                context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

            if (details != null)
            {
                setStatus(details.StatusCode);
                setTitle(details.Title);
                if (details.Errors is not null)
                {
                    var errorsStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                    Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)!.ToList()
                        .ForEach(f => errors[f.Key] = string.Join(", ", f.Value));
                }
                else
                {
                    errors[details.Title] = details.Detail;
                }
            }
            else
            {
                errors["ex"] = ex.Message;
            }
        }
    }
}
