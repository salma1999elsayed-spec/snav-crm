using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Attachment.v1;
using App.Grpc.Protobuf.CRM.Attachment.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Attachment;
using CRM.Attachment.Features.CreatingAttachment.V1;
using CRM.Attachment.Features.DeletingAttachment.V1;
using CRM.Attachment.Features.GettingAllAttachment.V1;
using CRM.Attachment.Features.GettingByIdAttachment.V1;
using CRM.Attachment.Features.GettingAttachmentContent.V1;

namespace CRM.GrpcServices.Attachment.V1
{
    public class GrpcAttachmentServer : CRMAttachments.CRMAttachmentsBase
    {
        private readonly ILogger<GrpcAttachmentServer> _logger;
        private readonly IMediator _mediator;

        public GrpcAttachmentServer(ILogger<GrpcAttachmentServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<AttachmentResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new AttachmentResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdAttachment(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<AttachmentPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new AttachmentPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Attachment.Features.GettingPageAttachment.V1.GetPageAttachments(request));
                res.Data = new AttachmentPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcAttachmentServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<AttachmentListResDtoMessage> GetAll(GetAttachmentsRequest request, ServerCallContext context)
        {
            var res = new AttachmentListResDtoMessage { Status = 200, Data = new AttachmentListResDto() };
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

                Guid? actId = null;
                if (!string.IsNullOrWhiteSpace(request.ActivityId) && Guid.TryParse(request.ActivityId, out var parsedActId))
                    actId = parsedActId;

                var items = await _mediator.Send(new GetAllAttachment(leadId, contactId, accountId, oppId, actId,
                    OptionalId(request.CampaignId), OptionalId(request.CaseId)));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAttachmentServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<AttachmentResDtoMessage> Add(CreateAttachmentRequest request, ServerCallContext context)
        {
            var res = new AttachmentResDtoMessage { Status = 200 };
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

                Guid? actId = null;
                if (!string.IsNullOrWhiteSpace(request.ActivityId) && Guid.TryParse(request.ActivityId, out var parsedActId))
                    actId = parsedActId;

                // The file itself, sent as a data: URL in FileUrl: the gateway does not bind the bytes
                // field (Content) from JSON, so the browser sends the file as base64 text there.
                var content = request.Content.IsEmpty ? null : request.Content.ToByteArray();
                var fileUrl = request.FileUrl;
                var contentType = request.ContentType;
                if (content is null && CRM.Attachment.AttachmentDataUrl.TryDecode(fileUrl, out var bytes, out var dataType))
                {
                    content = bytes;
                    fileUrl = "";
                    if (string.IsNullOrWhiteSpace(contentType)) contentType = dataType;
                }

                var command = new CreateAttachment(
                    request.FileName,
                    fileUrl,
                    request.FileSize,
                    contentType,
                    request.Description,
                    leadId,
                    contactId,
                    accountId,
                    oppId,
                    actId,
                    OptionalId(request.CampaignId),
                    OptionalId(request.CaseId),
                    content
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

                await _mediator.Send(new DeleteAttachment(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAttachmentServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static Guid? OptionalId(string? id) =>
            !string.IsNullOrWhiteSpace(id) && Guid.TryParse(id, out var parsed) ? parsed : null;

        /// <summary>Downloads a file the server keeps.</summary>
        public override async Task<AttachmentContentResDtoMessage> GetContent(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new AttachmentContentResDtoMessage { Status = 200 };
            try
            {
                var file = await _mediator.Send(new GetAttachmentContent(GrpcErrors.ParseId(request.Id)));
                res.Data = new AttachmentContentResponse
                {
                    FileName = file.FileName,
                    ContentType = file.ContentType,
                    Content = Google.Protobuf.ByteString.CopyFrom(file.Content),
                };
            }
            catch (Exception ex)
            {
                GrpcErrors.Apply(_logger, nameof(GrpcAttachmentServer), nameof(GetContent), ex, context, res.Errors,
                    s => res.Status = s, t => res.Title = t);
            }
            return res;
        }

        public static AttachmentResponse MapToResponse(AttachmentResult r)
        {
            var resp = new AttachmentResponse
            {
                Id = r.Id.ToString(),
                FileName = r.FileName,
                FileUrl = r.FileUrl,
                ContentType = r.ContentType,
                Description = r.Description,
                LeadId = r.LeadId?.ToString(),
                ContactId = r.ContactId?.ToString(),
                AccountId = r.AccountId?.ToString(),
                OpportunityId = r.OpportunityId?.ToString(),
                ActivityId = r.ActivityId?.ToString(),
                CreatedAt = r.CreatedAt.ToProtobufTimestampForceUtc(),
                CampaignId = r.CampaignId?.ToString(),
                CaseId = r.CaseId?.ToString(),
                HasContent = r.HasContent,
                CreatedBy = r.CreatedBy ?? ""
            };
            if (r.FileSize.HasValue) resp.FileSize = r.FileSize.Value;
            return resp;
        }

        private void HandleException(Exception ex, AttachmentResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAttachmentServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
