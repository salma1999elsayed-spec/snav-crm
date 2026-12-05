using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.OrderLineItem.v1;
using App.Grpc.Protobuf.CRM.OrderLineItem.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.OrderLineItem.Features.CreatingOrderLineItem.V1;
using CRM.OrderLineItem.Features.DeletingOrderLineItem.V1;
using CRM.OrderLineItem.Features.GettingAllOrderLineItem.V1;
using CRM.OrderLineItem.Features.UpdatingOrderLineItem.V1;

namespace CRM.GrpcServices.OrderLineItem.V1
{
    public class GrpcOrderLineItemServer : CRMOrderLineItems.CRMOrderLineItemsBase
    {
        private readonly ILogger<GrpcOrderLineItemServer> _logger;
        private readonly IMediator _mediator;

        public GrpcOrderLineItemServer(ILogger<GrpcOrderLineItemServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<OrderLineItemListResDtoMessage> GetAll(GetOrderLineItemsRequest request, ServerCallContext context)
        {
            var res = new OrderLineItemListResDtoMessage { Status = 200, Data = new OrderLineItemListResDto() };
            try
            {
                if (!Guid.TryParse(request.OrderId, out var orderId))
                    throw new ValidationException("OrderId is invalid format");

                var items = await _mediator.Send(new GetAllOrderLineItem(orderId));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOrderLineItemServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<OrderLineItemResDtoMessage> Add(CreateOrderLineItemRequest request, ServerCallContext context)
        {
            var res = new OrderLineItemResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.OrderId, out var orderId))
                    throw new ValidationException("OrderId is invalid format");
                if (!Guid.TryParse(request.PricebookEntryId, out var entryId))
                    throw new ValidationException("PricebookEntryId is invalid format");

                var command = new CreateOrderLineItem(
                    orderId,
                    entryId,
                    (decimal)request.Quantity,
                    request.UnitPrice != null ? (decimal)request.UnitPrice.Value : null,
                    (decimal)request.Discount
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

        public override async Task<OrderLineItemResDtoMessage> Update(UpdateOrderLineItemRequest request, ServerCallContext context)
        {
            var res = new OrderLineItemResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateOrderLineItem(
                    id,
                    (decimal)request.Quantity,
                    (decimal)request.UnitPrice,
                    (decimal)request.Discount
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

                await _mediator.Send(new DeleteOrderLineItem(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOrderLineItemServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static OrderLineItemResponse MapToResponse(CRM.OrderLineItem.OrderLineItemResult r)
        {
            return new OrderLineItemResponse
            {
                Id = r.Id.ToString(),
                OrderId = r.OrderId.ToString(),
                PricebookEntryId = r.PricebookEntryId.ToString(),
                Quantity = (double)r.Quantity,
                UnitPrice = (double)r.UnitPrice,
                Discount = (double)r.Discount,
                TotalPrice = (double)r.TotalPrice,
                // An ERP order's lines are on a book the device may not hold, so the line names its product.
                ProductName = r.PricebookEntry?.Product?.Name,
                ProductCode = r.PricebookEntry?.Product?.Code
            };
        }

        private void HandleException(Exception ex, OrderLineItemResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOrderLineItemServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
