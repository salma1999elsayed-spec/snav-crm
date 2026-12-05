using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.AssignmentRule.v1;
using App.Grpc.Protobuf.CRM.AssignmentRule.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.AssignmentRule;
using CRM.AssignmentRule.Features.CreatingAssignmentRule.V1;
using CRM.AssignmentRule.Features.DeletingAssignmentRule.V1;
using CRM.AssignmentRule.Features.GettingAllAssignmentRule.V1;
using CRM.AssignmentRule.Features.UpdatingAssignmentRule.V1;

namespace CRM.GrpcServices.AssignmentRule.V1
{
    public class GrpcAssignmentRuleServer : CRMAssignmentRules.CRMAssignmentRulesBase
    {
        private readonly ILogger<GrpcAssignmentRuleServer> _logger;
        private readonly IMediator _mediator;

        public GrpcAssignmentRuleServer(ILogger<GrpcAssignmentRuleServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<AssignmentRuleListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
        {
            var res = new AssignmentRuleListResDtoMessage { Status = 200, Data = new AssignmentRuleListResDto() };
            try
            {
                var items = await _mediator.Send(new GetAllAssignmentRule(null, null));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAssignmentRuleServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<AssignmentRuleResDtoMessage> Add(CreateAssignmentRuleRequest request, ServerCallContext context)
        {
            var res = new AssignmentRuleResDtoMessage { Status = 200 };
            try
            {
                Guid? targetQueueId = null;
                if (!string.IsNullOrWhiteSpace(request.TargetQueueId) && Guid.TryParse(request.TargetQueueId, out var parsedQid))
                    targetQueueId = parsedQid;

                var command = new CreateAssignmentRule(
                    request.Name,
                    request.EntityType,
                    request.FieldName,
                    request.Operator,
                    request.FieldValue,
                    targetQueueId,
                    request.Priority,
                    request.IsActive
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

        public override async Task<AssignmentRuleResDtoMessage> Update(UpdateAssignmentRuleRequest request, ServerCallContext context)
        {
            var res = new AssignmentRuleResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                Guid? targetQueueId = null;
                if (!string.IsNullOrWhiteSpace(request.TargetQueueId) && Guid.TryParse(request.TargetQueueId, out var parsedQid))
                    targetQueueId = parsedQid;

                var command = new UpdateAssignmentRule(
                    id,
                    request.Name,
                    request.FieldName,
                    request.Operator,
                    request.FieldValue,
                    targetQueueId,
                    request.Priority,
                    request.IsActive
                );

                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Update), context);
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

                await _mediator.Send(new DeleteAssignmentRule(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAssignmentRuleServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public static AssignmentRuleResponse MapToResponse(AssignmentRuleResult r)
        {
            return new AssignmentRuleResponse
            {
                Id = r.Id.ToString(),
                Name = r.Name,
                EntityType = r.EntityType,
                FieldName = r.FieldName,
                Operator = r.Operator,
                FieldValue = r.FieldValue,
                TargetQueueId = r.TargetQueueId?.ToString(),
                Priority = r.Priority,
                IsActive = r.IsActive,
                TargetQueueName = r.TargetQueue?.Name
            };
        }

        private void HandleException(Exception ex, AssignmentRuleResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAssignmentRuleServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
