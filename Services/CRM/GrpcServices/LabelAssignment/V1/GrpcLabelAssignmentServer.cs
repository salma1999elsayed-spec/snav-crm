using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.LabelAssignment.v1;
using App.Grpc.Protobuf.CRM.LabelAssignment.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.LabelAssignment;
using CRM.LabelAssignment.Features.CreatingLabelAssignment.V1;
using CRM.LabelAssignment.Features.DeletingLabelAssignment.V1;
using CRM.LabelAssignment.Features.GettingAllLabelAssignment.V1;

namespace CRM.GrpcServices.LabelAssignment.V1
{
    public class GrpcLabelAssignmentServer : CRMLabelAssignments.CRMLabelAssignmentsBase
    {
        private readonly ILogger<GrpcLabelAssignmentServer> _logger;
        private readonly IMediator _mediator;

        public GrpcLabelAssignmentServer(ILogger<GrpcLabelAssignmentServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<LabelAssignmentPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new LabelAssignmentPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.LabelAssignment.Features.GettingPageLabelAssignment.V1.GetPageLabelAssignments(request));
                res.Data = new LabelAssignmentPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcLabelAssignmentServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<LabelAssignmentListResDtoMessage> GetAll(GetLabelAssignmentsRequest request, ServerCallContext context)
        {
            var res = new LabelAssignmentListResDtoMessage { Status = 200, Data = new LabelAssignmentListResDto() };
            try
            {
                Guid? leadId = null;
                if (!string.IsNullOrWhiteSpace(request.LeadId) && Guid.TryParse(request.LeadId, out var parsedLid))
                    leadId = parsedLid;

                Guid? contactId = null;
                if (!string.IsNullOrWhiteSpace(request.ContactId) && Guid.TryParse(request.ContactId, out var parsedCid))
                    contactId = parsedCid;

                Guid? accountId = null;
                if (!string.IsNullOrWhiteSpace(request.AccountId) && Guid.TryParse(request.AccountId, out var parsedAid))
                    accountId = parsedAid;

                Guid? oppId = null;
                if (!string.IsNullOrWhiteSpace(request.OpportunityId) && Guid.TryParse(request.OpportunityId, out var parsedOid))
                    oppId = parsedOid;

                var items = await _mediator.Send(new GetAllLabelAssignment(leadId, contactId, accountId, oppId));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLabelAssignmentServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LabelAssignmentResDtoMessage> Add(CreateLabelAssignmentRequest request, ServerCallContext context)
        {
            var res = new LabelAssignmentResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.LabelId, out var labelId))
                    throw new ValidationException("LabelId is invalid format");

                Guid? leadId = null;
                if (!string.IsNullOrWhiteSpace(request.LeadId) && Guid.TryParse(request.LeadId, out var parsedLid))
                    leadId = parsedLid;

                Guid? contactId = null;
                if (!string.IsNullOrWhiteSpace(request.ContactId) && Guid.TryParse(request.ContactId, out var parsedCid))
                    contactId = parsedCid;

                Guid? accountId = null;
                if (!string.IsNullOrWhiteSpace(request.AccountId) && Guid.TryParse(request.AccountId, out var parsedAid))
                    accountId = parsedAid;

                Guid? oppId = null;
                if (!string.IsNullOrWhiteSpace(request.OpportunityId) && Guid.TryParse(request.OpportunityId, out var parsedOid))
                    oppId = parsedOid;

                var command = new CreateLabelAssignment(
                    labelId,
                    leadId,
                    contactId,
                    accountId,
                    oppId
                );

                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Add), context);
            }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                await _mediator.Send(new DeleteLabelAssignment(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLabelAssignmentServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public static LabelAssignmentResponse MapToResponse(LabelAssignmentResult r)
        {
            return new LabelAssignmentResponse
            {
                Id = r.Id.ToString(),
                LabelId = r.LabelId.ToString(),
                LeadId = r.LeadId?.ToString(),
                ContactId = r.ContactId?.ToString(),
                AccountId = r.AccountId?.ToString(),
                OpportunityId = r.OpportunityId?.ToString(),
                LabelName = r.Label?.Name,
                LabelColor = r.Label?.Color
            };
        }

        private void HandleException(Exception ex, LabelAssignmentResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLabelAssignmentServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
