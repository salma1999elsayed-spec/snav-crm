using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.QuoteLineItem.v1;
using App.Grpc.Protobuf.CRM.QuoteLineItem.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.QuoteLineItem.Features.CreatingQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.DeletingQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.GettingAllQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.GettingByIdQuoteLineItem.V1;
using CRM.QuoteLineItem.Features.UpdatingQuoteLineItem.V1;

namespace CRM.GrpcServices.QuoteLineItem.V1
{
    public class GrpcQuoteLineItemServer : CRMQuoteLineItems.CRMQuoteLineItemsBase
    {
        private readonly ILogger<GrpcQuoteLineItemServer> _logger;
        private readonly IMediator _mediator;

        public GrpcQuoteLineItemServer(ILogger<GrpcQuoteLineItemServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<QuoteLineItemResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new QuoteLineItemResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdQuoteLineItem(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        public override async Task<QuoteLineItemListResDtoMessage> GetAll(GetQuoteLineItemsRequest request, ServerCallContext context)
        {
            var res = new QuoteLineItemListResDtoMessage { Status = 200, Data = new QuoteLineItemListResDto() };
            try
            {
                if (!Guid.TryParse(request.QuoteId, out var quoteId))
                    throw new ValidationException("QuoteId is invalid format");

                var items = await _mediator.Send(new GetAllQuoteLineItem(quoteId));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQuoteLineItemServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<QuoteLineItemResDtoMessage> Add(CreateQuoteLineItemRequest request, ServerCallContext context)
        {
            var res = new QuoteLineItemResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.QuoteId, out var quoteId))
                    throw new ValidationException("QuoteId is invalid format");
                if (!Guid.TryParse(request.PricebookEntryId, out var entryId))
                    throw new ValidationException("PricebookEntryId is invalid format");

                var command = new CreateQuoteLineItem(
                    quoteId,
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

        public override async Task<QuoteLineItemResDtoMessage> Update(UpdateQuoteLineItemRequest request, ServerCallContext context)
        {
            var res = new QuoteLineItemResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateQuoteLineItem(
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

                await _mediator.Send(new DeleteQuoteLineItem(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQuoteLineItemServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static QuoteLineItemResponse MapToResponse(CRM.QuoteLineItem.QuoteLineItemResult r)
        {
            return new QuoteLineItemResponse
            {
                Id = r.Id.ToString(),
                QuoteId = r.QuoteId.ToString(),
                PricebookEntryId = r.PricebookEntryId.ToString(),
                Quantity = (double)r.Quantity,
                UnitPrice = (double)r.UnitPrice,
                Discount = (double)r.Discount,
                TotalPrice = (double)r.TotalPrice,
                ListPrice = r.PricebookEntry != null ? (double)r.PricebookEntry.ListPrice : 0,
                ProductName = r.PricebookEntry?.Product?.Name,
                ProductCode = r.PricebookEntry?.Product?.Code
            };
        }

        private void HandleException(Exception ex, QuoteLineItemResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQuoteLineItemServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
