using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Quote.v1;
using App.Grpc.Protobuf.CRM.Quote.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Quote.Features.CreatingQuote.V1;
using CRM.Quote.Features.DeletingQuote.V1;
using CRM.Quote.Features.GettingAllQuote.V1;
using CRM.Quote.Features.GettingByIdQuote.V1;
using CRM.Quote.Features.SyncingQuote.V1;
using CRM.Quote.Features.UpdatingQuote.V1;

namespace CRM.GrpcServices.Quote.V1
{
    public class GrpcQuoteServer : CRMQuotes.CRMQuotesBase
    {
        private readonly ILogger<GrpcQuoteServer> _logger;
        private readonly IMediator _mediator;

        public GrpcQuoteServer(ILogger<GrpcQuoteServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<QuoteResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new QuoteResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdQuote(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        public override async Task<QuoteListResDtoMessage> GetAll(GetQuotesRequest request, ServerCallContext context)
        {
            var res = new QuoteListResDtoMessage { Status = 200, Data = new QuoteListResDto() };
            try
            {
                Guid? oppId = null;
                if (!string.IsNullOrWhiteSpace(request.OpportunityId) && Guid.TryParse(request.OpportunityId, out var parsed))
                    oppId = parsed;

                var items = await _mediator.Send(new GetAllQuote(oppId));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQuoteServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<QuotePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new QuotePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Quote.Features.GettingPageQuote.V1.GetPageQuotes(request.Search) { GrpcReq = request });
                res.Data = new QuotePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcQuoteServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<QuoteResDtoMessage> Add(CreateQuoteRequest request, ServerCallContext context)
        {
            var res = new QuoteResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.OpportunityId, out var oppId))
                    throw new ValidationException("OpportunityId is invalid format");

                var command = new CreateQuote(
                    request.Name,
                    oppId,
                    request.Status,
                    request.ExpirationDate?.ToDateTime(),
                    request.Description,
                    request.WarehouseErpId,
                    request.WarehouseCode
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

        public override async Task<QuoteResDtoMessage> Update(UpdateQuoteRequest request, ServerCallContext context)
        {
            var res = new QuoteResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateQuote(
                    id,
                    request.Name,
                    request.Status,
                    request.ExpirationDate?.ToDateTime(),
                    request.Description,
                    request.WarehouseErpId,
                    request.WarehouseCode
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

                await _mediator.Send(new DeleteQuote(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQuoteServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<QuoteResDtoMessage> SyncQuote(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new QuoteResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new SyncQuote(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(SyncQuote), context);
            }
            return res;
        }

        private static QuoteResponse MapToResponse(CRM.Quote.QuoteResult r)
        {
            return new QuoteResponse
            {
                Id = r.Id.ToString(),
                Name = r.Name,
                OpportunityId = r.OpportunityId?.ToString() ?? "",
                Status = r.Status,
                IsSynced = r.IsSynced,
                ExpirationDate = r.ExpirationDate?.ToProtobufTimestampForceUtc(),
                Description = r.Description,
                WarehouseErpId = r.WarehouseErpId,
                WarehouseCode = r.WarehouseCode,
                ErpId = r.ErpId,
                ErpNo = r.ErpNo,
                SentToErpAt = r.SentToErpAt?.ToProtobufTimestampForceUtc(),
                AccountId = r.AccountId?.ToString(),
                PriceBookId = r.PriceBookId?.ToString(),
                CurrencyCode = r.CurrencyCode,
                ErpStatus = r.ErpStatus,
                FromErp = r.FromErp,
                AccountName = r.AccountName,
                GrandTotal = (double)r.GrandTotal,
                OpportunityName = r.OpportunityName,
                // QuoteResponse.created_at (21) is not in gnav-proto yet; set CreatedAt = r.CreatedAt?.ToProtobufTimestampForceUtc()
                // here once it is, or the service does not build.
            };
        }

        private void HandleException(Exception ex, QuoteResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcQuoteServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
