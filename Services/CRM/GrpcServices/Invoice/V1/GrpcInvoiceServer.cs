using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Invoice.v1;
using App.Grpc.Protobuf.CRM.Invoice.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Invoice.Features.DeletingInvoice.V1;
using CRM.Invoice.Features.GeneratingInvoice.V1;
using CRM.Invoice.Features.GettingAllInvoice.V1;
using CRM.Invoice.Features.GettingByIdInvoice.V1;

namespace CRM.GrpcServices.Invoice.V1
{
    public class GrpcInvoiceServer : CRMInvoices.CRMInvoicesBase
    {
        private readonly ILogger<GrpcInvoiceServer> _logger;
        private readonly IMediator _mediator;

        public GrpcInvoiceServer(ILogger<GrpcInvoiceServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<InvoiceResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new InvoiceResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdInvoice(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        public override async Task<InvoiceListResDtoMessage> GetAll(GetInvoicesRequest request, ServerCallContext context)
        {
            var res = new InvoiceListResDtoMessage { Status = 200, Data = new InvoiceListResDto() };
            try
            {
                Guid? orderId = null;
                if (!string.IsNullOrWhiteSpace(request.OrderId) && Guid.TryParse(request.OrderId, out var parsedOid))
                    orderId = parsedOid;

                Guid? accountId = null;
                if (!string.IsNullOrWhiteSpace(request.AccountId) && Guid.TryParse(request.AccountId, out var parsedAid))
                    accountId = parsedAid;

                var items = await _mediator.Send(new GetAllInvoice(accountId, orderId, null, null));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcInvoiceServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<InvoicePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new InvoicePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Invoice.Features.GettingPageInvoice.V1.GetPageInvoices(request.Search) { GrpcReq = request });
                res.Data = new InvoicePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcInvoiceServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<InvoiceResDtoMessage> GenerateInvoice(GenerateInvoiceRequest request, ServerCallContext context)
        {
            var res = new InvoiceResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.OrderId, out var orderId))
                    throw new ValidationException("OrderId is invalid format");

                var command = new GenerateInvoice(
                    orderId,
                    request.PaymentTermsDays,
                    request.Notes
                );
                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GenerateInvoice), context);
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

                await _mediator.Send(new DeleteInvoice(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcInvoiceServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public static InvoiceResponse MapToResponse(CRM.Invoice.InvoiceResult r)
        {
            var resp = new InvoiceResponse
            {
                Id = r.Id.ToString(),
                InvoiceNumber = r.InvoiceNumber,
                OrderId = r.OrderId?.ToString() ?? "",
                OrderNumber = r.OrderNumber,
                AccountId = r.AccountId.ToString(),
                AccountName = r.AccountName,
                OpportunityId = r.OpportunityId?.ToString(),
                Currency = r.Currency,
                InvoiceDate = r.InvoiceDate.ToProtobufTimestampForceUtc(),
                DueDate = r.DueDate.ToProtobufTimestampForceUtc(),
                TotalAmount = (double)r.TotalAmount,
                Notes = r.Notes,
                AmountPaid = (double)r.AmountPaid,
                BalanceDue = (double)r.BalanceDue,
                PaymentStatus = r.PaymentStatus,
                FromErp = r.FromErp,
                ErpId = r.ErpId,
                ErpStatus = r.ErpStatus
            };

            r.Items?.ForEach(item => resp.Items.Add(new InvoiceLineItemDto
            {
                Id = item.Id.ToString(),
                InvoiceId = item.InvoiceId.ToString(),
                ProductId = item.ProductId?.ToString(),
                ProductName = item.ProductName,
                ProductCode = item.ProductCode,
                Quantity = (double)item.Quantity,
                UnitPrice = (double)item.UnitPrice,
                Discount = (double)item.Discount,
                TotalPrice = (double)item.TotalPrice
            }));

            r.Payments?.ForEach(p => resp.Payments.Add(new InvoicePaymentDto
            {
                Id = p.Id.ToString(),
                InvoiceId = p.InvoiceId.ToString(),
                Amount = (double)p.Amount,
                PaymentDate = p.PaymentDate.ToProtobufTimestampForceUtc(),
                Method = p.Method,
                Reference = p.Reference,
                RecordedAt = p.RecordedAt.ToProtobufTimestampForceUtc()
            }));

            return resp;
        }

        private void HandleException(Exception ex, InvoiceResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcInvoiceServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
