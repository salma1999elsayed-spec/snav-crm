using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.QueueMember.v1;
using App.Grpc.Protobuf.CRM.QueueMember.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.QueueMember.Features.CreatingQueueMember.V1;
using CRM.QueueMember.Features.DeletingQueueMember.V1;
using CRM.QueueMember.Features.GettingAllQueueMember.V1;

namespace CRM.GrpcServices.QueueMember.V1
{
    public class GrpcQueueMemberServer : CRMQueueMembers.CRMQueueMembersBase
    {
        private readonly ILogger<GrpcQueueMemberServer> _logger;
        private readonly IMediator _mediator;

        public GrpcQueueMemberServer(ILogger<GrpcQueueMemberServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<QueueMemberPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new QueueMemberPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.QueueMember.Features.GettingPageQueueMember.V1.GetPageQueueMembers(request));
                res.Data = new QueueMemberPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(new QueueMemberResponse
                {
                    Id = item.Id.ToString(),
                    QueueId = item.QueueId.ToString(),
                    UserId = item.UserId
                }));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcQueueMemberServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<QueueMemberListResDtoMessage> GetAll(GetQueueMembersRequest request, ServerCallContext context)
        {
            var res = new QueueMemberListResDtoMessage { Status = 200, Data = new QueueMemberListResDto() };
            try
            {
                if (!Guid.TryParse(request.QueueId, out var queueId))
                    throw new ValidationException("QueueId is invalid format");

                var items = await _mediator.Send(new GetAllQueueMember(queueId));
                items.ForEach(item => res.Data.Items.Add(new QueueMemberResponse
                {
                    Id = item.Id.ToString(),
                    QueueId = item.QueueId.ToString(),
                    UserId = item.UserId
                }));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueMemberServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<QueueMemberResDtoMessage> Add(CreateQueueMemberRequest request, ServerCallContext context)
        {
            var res = new QueueMemberResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.QueueId, out var queueId))
                    throw new ValidationException("QueueId is invalid format");

                var command = new CreateQueueMember(queueId, request.UserId);
                var result = await _mediator.Send(command);
                res.Data = new QueueMemberResponse
                {
                    Id = result.Id.ToString(),
                    QueueId = result.QueueId.ToString(),
                    UserId = result.UserId
                };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueMemberServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                await _mediator.Send(new DeleteQueueMember(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueMemberServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
    }
}
