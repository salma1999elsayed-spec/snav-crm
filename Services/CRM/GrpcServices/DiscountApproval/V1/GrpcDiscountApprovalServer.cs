using App.Grpc.Protobuf.Common.v1.DTO;
using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.CRM.DiscountApproval.v1;
using App.Grpc.Protobuf.CRM.DiscountApproval.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.DiscountApproval.Features.DecidingDiscountApproval.V1;
using CRM.DiscountApproval.Features.GettingAllDiscountApproval.V1;

namespace CRM.GrpcServices.DiscountApproval.V1
{
    public class GrpcDiscountApprovalServer : CRMDiscountApprovals.CRMDiscountApprovalsBase
    {
        private readonly ILogger<GrpcDiscountApprovalServer> _logger;
        private readonly IMediator _mediator;

        public GrpcDiscountApprovalServer(ILogger<GrpcDiscountApprovalServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<DiscountApprovalPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new DiscountApprovalPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.DiscountApproval.Features.GettingPageDiscountApproval.V1.GetPageDiscountApprovals(request));
                res.Data = new DiscountApprovalPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcDiscountApprovalServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<DiscountApprovalListResDtoMessage> GetAll(GetDiscountApprovalsRequest request, ServerCallContext context)
        {
            var res = new DiscountApprovalListResDtoMessage { Status = 200, Data = new DiscountApprovalListResDto() };
            try
            {
                Guid? oppId = null;
                if (!string.IsNullOrWhiteSpace(request.OpportunityId) && Guid.TryParse(request.OpportunityId, out var parsed))
                    oppId = parsed;

                var items = await _mediator.Send(new GetAllDiscountApproval(oppId, null));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDiscountApprovalServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors != null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);
            }
            return res;
        }

        public override async Task<DiscountApprovalResDtoMessage> DecideDiscountApproval(DecideDiscountApprovalRequest request, ServerCallContext context)
        {
            var res = new DiscountApprovalResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new DecideDiscountApproval(id, request.Approve, request.ApproverId, request.Comments);
                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(DecideDiscountApproval), context);
            }
            return res;
        }

        private static DiscountApprovalResponse MapToResponse(CRM.DiscountApproval.DiscountApprovalResult r)
        {
            return new DiscountApprovalResponse
            {
                Id = r.Id.ToString(),
                OpportunityId = r.OpportunityId.ToString(),
                RequestedBy = r.RequestedBy,
                DiscountPercent = (double)r.DiscountPercent,
                Status = r.Status,
                ApproverId = r.ApproverId,
                Comments = r.Comments,
                DecisionDate = r.DecisionDate?.ToProtobufTimestampForceUtc(),
                CanDecide = r.CanDecide
            };
        }

        private void HandleException(Exception ex, DiscountApprovalResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDiscountApprovalServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

            if (details != null)
            {
                res.Status = details.StatusCode;
                res.Title = details.Title;
                if (details.Errors != null)
                {
                    var errorsStr = JsonConvert.SerializeObject(details.Errors);
                    JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                    {
                        res.Errors.Add(f.Key, string.Join(", ", f.Value));
                    });
                }
                else
                    res.Errors.Add(details.Title, details.Detail);
            }
            else
                res.Errors.Add("ex", ex.Message);
        }
    }
}
