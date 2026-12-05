using Grpc.Core;
using MediatR; 
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.ActivityPriority.Features.CreatingActivityPriority.V1;
 
using App.Grpc.Protobuf.CRM.ActivityPriority.v1.DTO;

namespace CRM.GrpcServices2.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using CRM.ActivityPriority.Features.GettingAllActivityPriority.V1;
    using CRM.ActivityPriority.Features;
    using CRM.ActivityPriority.Features.CreatingActivityPriority.V1;
    using CRM.ActivityPrioritys.Features.DeletingActivityPriority.V1;
    using CRM.ActivityPriority.Features.GettingByIdActivityPriority.V1;
    using CRM.ActivityPriority.Features.GettingPageActivityPrioritys.V1;
    using CRM.ActivityPriority.Features.UpdatingActivityPriority.V1;
    using App.Grpc.Protobuf.CRM.ActivityPriority.v1;
    using App.Grpc.Protobuf.CRM.ActivityPriority.v1;

    public class GrpcActivityPriorityServer : CRMActivityPrioritys.CRMActivityPrioritysBase
    {
        private readonly ILogger<GrpcActivityPriorityServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcActivityPriorityServer(ILogger<GrpcActivityPriorityServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

     
        public override async    Task<ActivityPriorityListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ActivityPriorityListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllActivityPriority(Ids: null, search: "") { grpcReq = r });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    var pr = new ActivityPriorityResponse()
                    {
                        Id = (string)item.Id.ToString() ??"", //.ToString(),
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async    Task<ActivityPriorityResDtoMessage> Add(CreateActivityPriorityRequest r, ServerCallContext context)
        {
            var res = new ActivityPriorityResDtoMessage() { Status = 200 };
            try
            {
                var req = new CreateActivityPriority(r.Code, r.Description, r.ArabicDescription);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ActivityPriorityResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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

        public override async    Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new DeleteActivityPriority(Id);
                var result = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<ActivityPriorityListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new ActivityPriorityListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllActivityPriority(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    var pr = new ActivityPriorityResponse()
                    {
                        Id = item.Id.ToString(),
                        Description = item.Description,
              
                      
                      
                      ArabicDescription=item.ArabicDescription, 
                      Code = item.Code  
                    };
                    res.Data.Items.Add(  pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<ActivityPriorityResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new ActivityPriorityResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdActivityPriority(Id);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ActivityPriorityResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async  Task<ActivityPriorityPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new ActivityPriorityPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageActivityPrioritys(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    var pr = new ActivityPriorityResponse()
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


        public override async  Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllActivityPriority(Ids: null, search: r.Search) { grpcReq = r });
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupListResDtoMessage() { Status = 200 };
            try
            {
                List<string> ids = r.Ids.ToList();
                var result = await _mediator.Send(new GetAllActivityPriority(Ids: ids, search: "") { grpcReq = null });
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async  Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdActivityPriority(Id);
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


        public override async  Task<CommonLookupPageResDtoMessage> LookupGetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new CommonLookupPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageActivityPrioritys(null, r.Search) { grpcReq = r };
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async  Task<ActivityPriorityResDtoMessage> Update(UpdateActivityPriorityRequest r, ServerCallContext context)
        {
            var res = new ActivityPriorityResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                var req = new UpdateActivityPriority(Id, r.Code, r.Description, r.ArabicDescription);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ActivityPriorityResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcActivityPriorityServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
