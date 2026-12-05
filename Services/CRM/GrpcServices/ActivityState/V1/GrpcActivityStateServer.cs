using Grpc.Core;
using MediatR; 
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.ActivityState.Features.CreatingActivityState.V1;
 
using App.Grpc.Protobuf.CRM.ActivityState.v1.DTO;

namespace CRM.GrpcServices.asa.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using CRM.ActivityState.Features.GettingAllActivityState.V1;
    using CRM.ActivityState.Features;
    using CRM.ActivityState.Features.CreatingActivityState.V1;
    using CRM.ActivityStates.Features.DeletingActivityState.V1;
    using CRM.ActivityState.Features.GettingByIdActivityState.V1;
    using CRM.ActivityState.Features.GettingPageActivityStates.V1;
    using CRM.ActivityState.Features.UpdatingActivityState.V1;
    using App.Grpc.Protobuf.CRM.ActivityState.v1;

    public class GrpcActivityStateServer : CRMActivityStates.CRMActivityStatesBase
    {
        private readonly ILogger<GrpcActivityStateServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcActivityStateServer(ILogger<GrpcActivityStateServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }


    

        public override async Task<ActivityStateListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ActivityStateListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllActivityState(Ids: null, search: "") { grpcReq = r });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    var pr = new ActivityStateResponse()
                    {
                        Id = (string)item.Id.ToString() ?? "", //.ToString(),
                        Description = item.Description,
                        ArabicDescription = item.ArabicDescription,
                        
                        Code = item.Code,
                        
                    };
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList().ForEach(f =>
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

        public override async Task<ActivityStateResDtoMessage> Add(CreateActivityStateRequest r, ServerCallContext context)
        {
            var res = new ActivityStateResDtoMessage() { Status = 200 };
            try
            {
                var req = new CreateActivityState(r.Code, r.Description, r.ArabicDescription );
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ActivityStateResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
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

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new DeleteActivityState(Id);
                var result = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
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

        public override async Task<ActivityStateListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new ActivityStateListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllActivityState(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    var pr = new ActivityStateResponse()
                    {
                        Id = item.Id.ToString(),
                        Description = item.Description,
                        
                        
                        ArabicDescription = item.ArabicDescription,
                        Code = item.Code
                    };
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList().ForEach(f =>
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

        public override async Task<ActivityStateResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new ActivityStateResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdActivityState(Id);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ActivityStateResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);

                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
                            {
                                res.Errors.Add(f.Key, string.Join(", ", f.Value));
                            })
                            ;
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);

            }
            return res;
        }
        public override async Task<ActivityStatePageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new ActivityStatePageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageActivityStates(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    var pr = new ActivityStateResponse()
                    {
                        Id = item.Id.ToString(),
                        Description = item.Description,
                        
                        
                        ArabicDescription = item.ArabicDescription,
                        Code = item.Code
                    };

                    res.Data.Items.Add(pr);
                });


            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);

                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
                            {
                                res.Errors.Add(f.Key, string.Join(", ", f.Value));
                            })
                            ;
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);

            }
            return res;
        }


        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllActivityState(Ids: null, search: r.Search) { grpcReq = r });
                CommonLookupListResDto commonLookupListResDto = new();
                res.Data = commonLookupListResDto;
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList().ForEach(f =>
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

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                List<string> ids = r.Ids.ToList();
                var result = await _mediator.Send(new GetAllActivityState(Ids: ids, search: "") { grpcReq = null });
                if (result != null) { }
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList().ForEach(f =>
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



        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdActivityState(Id);
                var result = await _mediator.Send(req);

                res.Data = new CommonLookupResDto()
                {
                    Id = result.Id.ToString(),
                    Text = result.Description,
                };

            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);

                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
                            {
                                res.Errors.Add(f.Key, string.Join(", ", f.Value));
                            })
                            ;
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);

            }
            return res;
        }


        public override async Task<CommonLookupPageResDtoMessage> LookupGetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageActivityStates(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };
                result?.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupRes = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description
                    };
                    res.Data.Items.Add(lookupRes);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
                            {
                                res.Errors.Add(f.Key, string.Join(", ", f.Value));
                            })
                            ;
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);
            }
            return res;
        }



        public override async Task<ActivityStateResDtoMessage> Update(UpdateActivityStateRequest r, ServerCallContext context)
        {
            var res = new ActivityStateResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                var req = new UpdateActivityState(Id, r.Code, r.Description, r.ArabicDescription );
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ActivityStateResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityStateServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);

                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
                            {
                                res.Errors.Add(f.Key, string.Join(", ", f.Value));
                            })
                            ;
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);

            }
            return res;
        }



    }
}
