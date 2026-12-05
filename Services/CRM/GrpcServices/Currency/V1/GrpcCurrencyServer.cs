using Grpc.Core;
using Google.Protobuf.Collections;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.currency.v1.DTO;
using App.Grpc.Protobuf.CRM.Currency.v1;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.Currency;
using CRM.Currency.Features.CreatingCurrency.V1;
using CRM.Currency.Features.DeletingCurrency.V1;
using CRM.Currency.Features.GettingAllCurrency.V1;
using CRM.Currency.Features.GettingByIdCurrency.V1;
using CRM.Currency.Features.GettingPageCurrency.V1;
using CRM.Currency.Features.UpdatingCurrency.V1;
using CRM.Currency.Features.ConvertingCurrency.V1;
using Mapster;

namespace CRM.GrpcServices.Currency.V1
{
    public class GrpcCurrencyServer : CRMCurrencies.CRMCurrenciesBase
    {
        private readonly ILogger<GrpcCurrencyServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcCurrencyServer(ILogger<GrpcCurrencyServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async Task<CurrencyResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CurrencyResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetByIdCurrency(ParseId(r.Id)));
                res.Data = ToResponse(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetByIdCurrency(ParseId(r.Id)));
                res.Data = ToLookup(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CurrencyListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CurrencyListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCurrency(ActiveOnly: null, Ids: r.Ids.ToList()));
                res.Data = new();
                res.Data.Items.AddRange(result.Select(ToResponse));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCurrency(ActiveOnly: null, Ids: r.Ids.ToList()));
                res.Data = new();
                res.Data.Items.AddRange(result.Select(ToLookup));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CurrencyListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CurrencyListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCurrency(ActiveOnly: null, Search: r.Search));
                res.Data = new();
                res.Data.Items.AddRange(result.Select(ToResponse));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllCurrency(ActiveOnly: true, Search: r.Search));
                res.Data = new();
                res.Data.Items.AddRange(result.Select(ToLookup));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CurrencyPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CurrencyPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageCurrency(r.Search) { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                res.Data.Items.AddRange(result.Items.Select(ToResponse));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CommonLookupPageResDtoMessage> LookupGetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupPageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetPageCurrency(r.Search) { grpcReq = r });
                res.Data = new() { PageInfo = result.PageInfo };
                res.Data.Items.AddRange(result.Items.Select(ToLookup));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CurrencyResDtoMessage> Add(CreateCurrencyRequest r, ServerCallContext context)
        {
            var res = new CurrencyResDtoMessage() { Status = 200 };
            try
            {
                var req = new CreateCurrency(
                    Code: r.Code,
                    Name: r.Name,
                    Symbol: r.Symbol,
                    ExchangeRate: (decimal)r.ExchangeRate,
                    IsCorporate: r.IsCorporate,
                    IsActive: r.IsActive);
                var result = await _mediator.Send(req);
                res.Data = ToResponse(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CurrencyResDtoMessage> Update(UpdateCurrencyRequest r, ServerCallContext context)
        {
            var res = new CurrencyResDtoMessage() { Status = 200 };
            try
            {
                var req = new UpdateCurrency(
                    Id: ParseId(r.Id),
                    Name: r.Name,
                    Symbol: r.Symbol,
                    ExchangeRate: (decimal)r.ExchangeRate,
                    IsCorporate: r.IsCorporate,
                    IsActive: r.IsActive);
                var result = await _mediator.Send(req);
                res.Data = ToResponse(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200, Title = "Successfully deleted" };
            try
            {
                await _mediator.Send(new DeleteCurrency(ParseId(r.Id)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCurrencyServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }

        private static Guid ParseId(string id)
        {
            if (!Guid.TryParse(id, out var parsed))
                throw new ValidationException("Id is invalid format " + id);
            return parsed;
        }

        private static CurrencyResponse ToResponse(CurrencyResult item) => new()
        {
            Id = item.Id.ToString(),
            Code = item.Code,
            Name = item.Name,
            Symbol = item.Symbol,
            ExchangeRate = (double)item.ExchangeRate,
            IsCorporate = item.IsCorporate,
            IsActive = item.IsActive,
        };

        private static CommonLookupResDto ToLookup(CurrencyResult item)
        {
            var lookup = new CommonLookupResDto { Id = item.Id.ToString(), Text = $"{item.Code} - {item.Name}" };
            lookup.Kv.Add("code", item.Code);
            if (!string.IsNullOrEmpty(item.Symbol)) lookup.Kv.Add("symbol", item.Symbol);
            return lookup;
        }

        public override async Task<ConvertCurrencyResDtoMessage> ConvertCurrency(ConvertCurrencyRequest request, ServerCallContext context)
        {
            var res = new ConvertCurrencyResDtoMessage { Status = 200 };
            try
            {
                var query = new CRM.Currency.Features.ConvertingCurrency.V1.ConvertCurrency((decimal)request.Amount, request.FromCurrencyCode);
                var result = await _mediator.Send(query);
                res.Data = new ConvertCurrencyResponse
                {
                    OriginalAmount = (double)result.OriginalAmount,
                    FromCurrencyCode = result.FromCurrencyCode,
                    ConvertedAmount = (double)result.ConvertedAmount,
                    CorporateCurrencyCode = result.CorporateCurrencyCode
                };
            }
            catch (Exception ex)
            {
                var correlationId = context.RequestHeaders.GetValue(AppConstants.CorrelationId);
                var tenantId = context.RequestHeaders.GetValue(AppConstants.TenantId);
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    correlationId, nameof(GrpcCurrencyServer), nameof(ConvertCurrency), tenantId, details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
                    }
                    else
                    {
                        res.Errors.Add(details.Title, details.Detail);
                    }
                }
                else
                {
                    res.Errors.Add("ex", ex.Message);
                }
            }
            return res;
        }
    }
}
