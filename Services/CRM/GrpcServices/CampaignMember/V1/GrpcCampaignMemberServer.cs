using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.CampaignMember.V1
{
    using App.Grpc.Protobuf.CRM.CampaignMember.v1;
    using App.Grpc.Protobuf.CRM.CampaignMember.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks;
    using BuildingBlocks.Exceptions;
    using CRM.CampaignMember.Features.CreatingCampaignMember.V1;
    using CRM.CampaignMember.Features.DeletingCampaignMember.V1;
    using CRM.CampaignMember.Features.GettingAllCampaignMember.V1;
    using CRM.CampaignMember.Features.UpdatingCampaignMember.V1;

    public class GrpcCampaignMemberServer : CRMCampaignMembers.CRMCampaignMembersBase
    {
        private readonly ILogger<GrpcCampaignMemberServer> _logger;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcCampaignMemberServer(ILogger<GrpcCampaignMemberServer> logger, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _mediator = mediator;
            _mapper = mapper;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<CampaignMemberPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new CampaignMemberPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.CampaignMember.Features.GettingPageCampaignMember.V1.GetPageCampaignMembers(request));
                res.Data = new CampaignMemberPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(_mapper.Map<CampaignMemberResponse>(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcCampaignMemberServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<CampaignMemberListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CampaignMemberListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCampaignMember(CampaignId: null, LeadId: null, ContactId: null));
                res.Data = new();
                result.ForEach(item => res.Data.Items.Add(_mapper.Map<CampaignMemberResponse>(item)));
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(GetAll), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CampaignMemberResDtoMessage> Add(CreateCampaignMemberRequest r, ServerCallContext context)
        {
            var res = new CampaignMemberResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.CampaignId, out Guid campaignId))
                    throw new ValidationException("CampaignId is invalid format " + r.CampaignId);
                var req = new CreateCampaignMember(
                    CampaignId: campaignId,
                    LeadId: r.LeadId.String_To_guid_OrNull(),
                    ContactId: r.ContactId.String_To_guid_OrNull(),
                    Status: string.IsNullOrWhiteSpace(r.Status) ? "Sent" : r.Status);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<CampaignMemberResponse>(result);
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(Add), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        /// <summary>A member's status in its campaign (Sent → Responded, ...).</summary>
        public override async Task<CampaignMemberResDtoMessage> Update(UpdateCampaignMemberRequest r, ServerCallContext context)
        {
            var res = new CampaignMemberResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid id))
                    throw new ValidationException("Id is invalid format " + r.Id);
                var result = await _mediator.Send(new UpdateCampaignMember(id, r.Status ?? ""));
                res.Data = _mapper.Map<CampaignMemberResponse>(result);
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
                await _mediator.Send(new DeleteCampaignMember(id));
            }
            catch (Exception ex) { ApplyError(res.Errors, ex, context, nameof(Delete), s => res.Status = s, t => res.Title = t); }
            return res;
        }

        private void ApplyError(Google.Protobuf.Collections.MapField<string, string> errors, Exception ex,
            ServerCallContext context, string action, Action<int> setStatus, Action<string> setTitle)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCampaignMemberServer), action,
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
