using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.OpportunityProduct.v1;
using App.Grpc.Protobuf.CRM.OpportunityProduct.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.OpportunityProduct.Features.CreatingOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.DeletingOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.GettingAllOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.GettingByIdOpportunityProduct.V1;
using CRM.OpportunityProduct.Features.UpdatingOpportunityProduct.V1;

namespace CRM.GrpcServices.OpportunityProduct.V1
{
    public class GrpcOpportunityProductServer : CRMOpportunityProducts.CRMOpportunityProductsBase
    {
        private readonly ILogger<GrpcOpportunityProductServer> _logger;
        private readonly IMediator _mediator;

        public GrpcOpportunityProductServer(ILogger<GrpcOpportunityProductServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<OpportunityProductResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new OpportunityProductResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdOpportunityProduct(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<OpportunityProductPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new OpportunityProductPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.OpportunityProduct.Features.GettingPageOpportunityProduct.V1.GetPageOpportunityProducts(request));
                res.Data = new OpportunityProductPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcOpportunityProductServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<OpportunityProductListResDtoMessage> GetAll(GetOpportunityProductsRequest request, ServerCallContext context)
        {
            var res = new OpportunityProductListResDtoMessage { Status = 200, Data = new OpportunityProductListResDto() };
            try
            {
                Guid? oppId = null;
                if (!string.IsNullOrWhiteSpace(request.OpportunityId) && Guid.TryParse(request.OpportunityId, out var parsed))
                    oppId = parsed;

                var items = await _mediator.Send(new GetAllOpportunityProduct(oppId));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityProductServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<OpportunityProductResDtoMessage> Add(CreateOpportunityProductRequest request, ServerCallContext context)
        {
            var res = new OpportunityProductResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.OpportunityId, out var oppId))
                    throw new ValidationException("OpportunityId is invalid format");
                if (!Guid.TryParse(request.PricebookEntryId, out var entryId))
                    throw new ValidationException("PricebookEntryId is invalid format");

                var command = new CreateOpportunityProduct(
                    oppId,
                    entryId,
                    (decimal)request.Quantity,
                    request.UnitPrice != null ? (decimal)request.UnitPrice.Value : null,
                    (decimal)request.Discount,
                    request.Description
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

        public override async Task<OpportunityProductResDtoMessage> Update(UpdateOpportunityProductRequest request, ServerCallContext context)
        {
            var res = new OpportunityProductResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateOpportunityProduct(
                    id,
                    (decimal)request.Quantity,
                    (decimal)request.UnitPrice,
                    (decimal)request.Discount,
                    request.Description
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

                await _mediator.Send(new DeleteOpportunityProduct(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityProductServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static OpportunityProductResponse MapToResponse(CRM.OpportunityProduct.OpportunityProductResult r)
        {
            return new OpportunityProductResponse
            {
                Id = r.Id.ToString(),
                OpportunityId = r.OpportunityId.ToString(),
                PricebookEntryId = r.PricebookEntryId.ToString(),
                Quantity = (double)r.Quantity,
                UnitPrice = (double)r.UnitPrice,
                Discount = (double)r.Discount,
                TotalPrice = (double)r.TotalPrice,
                Description = r.Description,
                ListPrice = r.PricebookEntry != null ? (double)r.PricebookEntry.ListPrice : 0,
                ProductName = r.PricebookEntry?.Product?.Name,
                ProductCode = r.PricebookEntry?.Product?.Code,
                ProductFamily = r.PricebookEntry?.Product?.ProductFamily
            };
        }

        private void HandleException(Exception ex, OpportunityProductResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityProductServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
