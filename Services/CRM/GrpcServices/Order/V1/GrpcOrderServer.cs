using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Order.v1;
using App.Grpc.Protobuf.CRM.Order.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Order.Features.CreatingOrder.V1;
using CRM.Order.Features.DeletingOrder.V1;
using CRM.Order.Features.GettingAllOrder.V1;
using CRM.Order.Features.GettingByIdOrder.V1;
using CRM.Order.Features.UpdatingOrder.V1;

namespace CRM.GrpcServices.Order.V1
{
    public class GrpcOrderServer : CRMOrders.CRMOrdersBase
    {
        private readonly ILogger<GrpcOrderServer> _logger;
        private readonly IMediator _mediator;

        public GrpcOrderServer(ILogger<GrpcOrderServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<OrderResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new OrderResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdOrder(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        public override async Task<OrderListResDtoMessage> GetAll(GetOrdersRequest request, ServerCallContext context)
        {
            var res = new OrderListResDtoMessage { Status = 200, Data = new OrderListResDto() };
            try
            {
                Guid? accId = null;
                if (!string.IsNullOrWhiteSpace(request.AccountId) && Guid.TryParse(request.AccountId, out var parsed))
                    accId = parsed;

                var items = await _mediator.Send(new GetAllOrder(accId, null, null));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOrderServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<OrderPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new OrderPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Order.Features.GettingPageOrder.V1.GetPageOrders(request.Search) { GrpcReq = request });
                res.Data = new OrderPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcOrderServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<OrderResDtoMessage> Add(CreateOrderRequest request, ServerCallContext context)
        {
            var res = new OrderResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.AccountId, out var accId))
                    throw new ValidationException("AccountId is invalid format");

                var orderNumber = !string.IsNullOrWhiteSpace(request.OrderNumber)
                    ? request.OrderNumber
                    : $"ORD-{DateTime.UtcNow:yyyyMMddHHmmss}";

                var command = new CreateOrder(
                    orderNumber,
                    accId,
                    request.OpportunityId.String_To_guid_OrNull(),
                    request.ContractId.String_To_guid_OrNull(),
                    request.QuoteId.String_To_guid_OrNull(),
                    request.Status,
                    request.OrderDate?.ToDateTime()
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

        public override async Task<OrderResDtoMessage> Update(UpdateOrderRequest request, ServerCallContext context)
        {
            var res = new OrderResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateOrder(id, request.Status, request.OrderDate?.ToDateTime(), request.ContractId);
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

                await _mediator.Send(new DeleteOrder(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOrderServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static OrderResponse MapToResponse(CRM.Order.OrderResult r)
        {
            return new OrderResponse
            {
                Id = r.Id.ToString(),
                OrderNumber = r.OrderNumber,
                AccountId = r.AccountId.ToString(),
                OpportunityId = r.OpportunityId?.ToString(),
                ContractId = r.ContractId?.ToString(),
                QuoteId = r.QuoteId?.ToString(),
                Status = r.Status,
                OrderDate = r.OrderDate?.ToProtobufTimestampForceUtc(),
                TotalAmount = r.TotalAmount.HasValue ? (double)r.TotalAmount.Value : null,
                FromErp = r.FromErp,
                ErpId = r.ErpId,
                ErpStatus = r.ErpStatus,
                CurrencyCode = r.CurrencyCode,
                PriceBookId = r.PriceBookId?.ToString(),
                AccountName = r.AccountName,
                OpportunityName = r.OpportunityName,
                QuoteNumber = r.QuoteNumber,
                Invoiced = r.Invoiced,
                CreatedAt = r.CreatedAt?.ToProtobufTimestampForceUtc()
            };
        }

        private void HandleException(Exception ex, OrderResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOrderServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
