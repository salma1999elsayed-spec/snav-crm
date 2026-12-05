using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Notification.v1;
using App.Grpc.Protobuf.CRM.Notification.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Notification;
using CRM.Notification.Features.GettingAllNotification.V1;
using CRM.Notification.Features.GettingUnreadNotificationCount.V1;
using CRM.Notification.Features.MarkingNotificationAsRead.V1;

namespace CRM.GrpcServices.Notification.V1
{
    public class GrpcNotificationServer : CRMNotifications.CRMNotificationsBase
    {
        private readonly ILogger<GrpcNotificationServer> _logger;
        private readonly IMediator _mediator;

        public GrpcNotificationServer(ILogger<GrpcNotificationServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<NotificationPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new NotificationPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Notification.Features.GettingPageNotification.V1.GetPageNotifications(request));
                res.Data = new NotificationPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcNotificationServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<NotificationListResDtoMessage> GetAll(GetNotificationsRequest request, ServerCallContext context)
        {
            var res = new NotificationListResDtoMessage { Status = 200, Data = new NotificationListResDto() };
            try
            {
                bool? unreadOnly = request.UnreadOnly != null ? request.UnreadOnly.Value : null;
                var items = await _mediator.Send(new GetAllNotification(request.UserId, unreadOnly));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcNotificationServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<UnreadNotificationCountResDtoMessage> GetUnreadNotificationCount(GetUnreadNotificationCountRequest request, ServerCallContext context)
        {
            var res = new UnreadNotificationCountResDtoMessage { Status = 200, Data = new UnreadNotificationCountResponse() };
            try
            {
                var count = await _mediator.Send(new GetUnreadNotificationCount(request.UserId));
                res.Data.Count = count;
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcNotificationServer), nameof(GetUnreadNotificationCount), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<CommondEmptyResDtoMessage> MarkNotificationAsRead(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                await _mediator.Send(new MarkNotificationAsRead(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcNotificationServer), nameof(MarkNotificationAsRead), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public static NotificationResponse MapToResponse(NotificationResult r)
        {
            return new NotificationResponse
            {
                Id = r.Id.ToString(),
                UserId = r.UserId,
                Title = r.Title,
                Body = r.Body,
                TargetEntityName = r.TargetEntityName,
                TargetEntityId = r.TargetEntityId?.ToString(),
                IsRead = r.IsRead,
                CreatedAt = r.CreatedAt.ToProtobufTimestampForceUtc()
            };
        }
    }
}
