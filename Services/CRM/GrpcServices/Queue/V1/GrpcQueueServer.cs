using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Queue.v1;
using App.Grpc.Protobuf.CRM.Queue.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.Queue.Features.CreatingQueue.V1;
using CRM.Queue.Features.DeletingQueue.V1;
using CRM.Queue.Features.GettingAllQueue.V1;
using CRM.Queue.Features.UpdatingQueue.V1;

namespace CRM.GrpcServices.Queue.V1
{
    public class GrpcQueueServer : CRMQueues.CRMQueuesBase
    {
        private readonly ILogger<GrpcQueueServer> _logger;
        private readonly IMediator _mediator;

        public GrpcQueueServer(ILogger<GrpcQueueServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<QueueListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
        {
            var res = new QueueListResDtoMessage { Status = 200, Data = new QueueListResDto() };
            try
            {
                var items = await _mediator.Send(new GetAllQueue(null));
                items.ForEach(item => res.Data.Items.Add(new QueueResponse
                {
                    Id = item.Id.ToString(),
                    Name = item.Name,
                    Description = item.Description,
                    IsActive = item.IsActive,
                    SupportedObjects = { SplitObjects(item.SupportedObjects) }
                }));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<QueueResDtoMessage> Add(CreateQueueRequest request, ServerCallContext context)
        {
            var res = new QueueResDtoMessage { Status = 200 };
            try
            {
                var command = new CreateQueue(request.Name, request.Description, request.IsActive)
                {
                    SupportedObjects = JoinObjects(request.SupportedObjects),
                };
                var result = await _mediator.Send(command);
                res.Data = new QueueResponse
                {
                    Id = result.Id.ToString(),
                    Name = result.Name,
                    Description = result.Description,
                    IsActive = result.IsActive,
                    SupportedObjects = { SplitObjects(result.SupportedObjects) }
                };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

                await _mediator.Send(new DeleteQueue(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<QueueResDtoMessage> Update(UpdateQueueRequest request, ServerCallContext context)
        {
            var res = new QueueResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new UpdateQueue(id, request.Name, request.Description, request.IsActive)
                {
                    SupportedObjects = JoinObjects(request.SupportedObjects),
                });
                res.Data = new QueueResponse
                {
                    Id = result.Id.ToString(),
                    Name = result.Name,
                    Description = result.Description,
                    IsActive = result.IsActive,
                    SupportedObjects = { SplitObjects(result.SupportedObjects) }
                };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQueueServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        /// <summary>The stored "lead,case" as the response's list.</summary>
        private static IEnumerable<string> SplitObjects(string? value) =>
            (value ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

        /// <summary>The request's list as stored: lower case, no repeats; null when empty.</summary>
        private static string? JoinObjects(IEnumerable<string> values)
        {
            var list = values.Select(v => v.Trim().ToLowerInvariant()).Where(v => v.Length > 0).Distinct().ToList();
            return list.Count == 0 ? null : string.Join(",", list);
        }
    }
}
