using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Invoice.v1.DTO;
using App.Grpc.Protobuf.CRM.Payment.v1;
using App.Grpc.Protobuf.CRM.Payment.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.GrpcServices.Invoice.V1;
using CRM.Payment;
using CRM.Payment.Features.DeletingPayment.V1;
using CRM.Payment.Features.GettingAllPayment.V1;
using CRM.Payment.Features.RecordingPayment.V1;

namespace CRM.GrpcServices.Payment.V1
{
    public class GrpcPaymentServer : CRMPayments.CRMPaymentsBase
    {
        private readonly ILogger<GrpcPaymentServer> _logger;
        private readonly IMediator _mediator;

        public GrpcPaymentServer(ILogger<GrpcPaymentServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<PaymentPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new PaymentPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Payment.Features.GettingPagePayment.V1.GetPagePayments(request));
                res.Data = new PaymentPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcPaymentServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<PaymentListResDtoMessage> GetAll(GetPaymentsRequest request, ServerCallContext context)
        {
            var res = new PaymentListResDtoMessage { Status = 200, Data = new PaymentListResDto() };
            try
            {
                Guid? invoiceId = null;
                if (!string.IsNullOrWhiteSpace(request.InvoiceId) && Guid.TryParse(request.InvoiceId, out var parsedInvId))
                    invoiceId = parsedInvId;

                DateTime? from = request.From != null ? request.From.ToDateTime() : null;
                DateTime? to = request.To != null ? request.To.ToDateTime() : null;

                var items = await _mediator.Send(new GetAllPayment(invoiceId, from, to));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcPaymentServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<InvoiceResDtoMessage> RecordPayment(RecordPaymentRequest request, ServerCallContext context)
        {
            var res = new InvoiceResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.InvoiceId, out var invoiceId))
                    throw new ValidationException("InvoiceId is invalid format");

                var paymentDate = request.PaymentDate != null ? request.PaymentDate.ToDateTime() : DateTime.UtcNow;

                var command = new RecordPayment(
                    invoiceId,
                    (decimal)request.Amount,
                    paymentDate,
                    request.Method,
                    request.Reference
                );

                var result = await _mediator.Send(command);
                res.Data = GrpcInvoiceServer.MapToResponse(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcPaymentServer), nameof(RecordPayment), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

                await _mediator.Send(new DeletePayment(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcPaymentServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public static PaymentResponse MapToResponse(PaymentResult r)
        {
            return new PaymentResponse
            {
                Id = r.Id.ToString(),
                InvoiceId = r.InvoiceId.ToString(),
                Amount = (double)r.Amount,
                PaymentDate = r.PaymentDate.ToProtobufTimestampForceUtc(),
                Method = r.Method,
                Reference = r.Reference,
                RecordedAt = r.RecordedAt.ToProtobufTimestampForceUtc()
            };
        }
    }
}
