

    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using Grpc.Core;
    using MediatR;
    using App.Grpc.Protobuf.crm.opportunitystate.v1;
    using App.Grpc.Protobuf.crm.opportunitystate.v1.DTO;
    using CRM.OpportunityState.Features.CreatingOpportunityState.V1;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.OpportunityState.Features.DeletingOpportunityState.V1;
    using CRM.OpportunityState.Features.GettingAllOpportunityState.V1;
    using CRM.OpportunityState.Features.GettingByIdOpportunityState.V1;
    using CRM.OpportunityState.Features.GettingPageOpportunityState.V1;
    using CRM.OpportunityState.Features.UpdatingOpportunityState.V1;


    namespace CRM.GrpcServices.OpportunityState.V1
    {
        public class GrpcOpportunityStateServer : CRMOpportunityState.CRMOpportunityStateBase
        {
            private readonly ILogger<GrpcOpportunityStateServer> _logger;
            private readonly IMediator _mediator;
            private readonly IMapper _mapper;

            public GrpcOpportunityStateServer(ILogger<GrpcOpportunityStateServer> logger, IMediator mediator, IMapper mapper)
            {
                _logger = logger;
                _mediator = mediator;
                _mapper = mapper;
            }


            public override async Task<OpportunityStateResDtoMessage> Add(CreateOpportunityStateRequest request, ServerCallContext context)
            {
                var res = new OpportunityStateResDtoMessage { Status = 200, Title = "Successfully Added" };
                try
                {
                    
                    var req = new CreateOpportunityState(
                        request.Name
                        );
                    var result = await _mediator.Send(req);

                    OpportunityStateResponse OpportunityStateResponse = _mapper.Map<OpportunityStateResponse>(result);
                    
                    res.Data = OpportunityStateResponse;
                    
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                        context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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


            public override async Task<OpportunityStateListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
            {
                var res = new OpportunityStateListResDtoMessage() { Status = 200 };
                res.Data = new();

                try
                {
                    var result = await _mediator.Send(new GetAllOpportunityState(Ids: null, search: request.Search) { grpcReq = request });
                
                    result.Items.ForEach(item =>
                    {
                        OpportunityStateResponse OpportunityStateResponse = new();

                        OpportunityStateResponse =_mapper.Map<OpportunityStateResponse>(item);

                    
                    


                        res.Data.Items.Add(OpportunityStateResponse);
                        

                    });

                    

                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto request, ServerCallContext context)
            {
                var res = new CommonLookupListResDtoMessage() { Status = 200 };
                try
                {
                    var result = await _mediator.Send(new GetAllOpportunityState(Ids: null, search: ""));
                    CommonLookupListResDto commonLookupListResDto = new();
                    res.Data = commonLookupListResDto;
                    result.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupResult = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Name,
                        };
                        res.Data.Items.Add(lookupResult);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<OpportunityStateListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
            {
                var res = new OpportunityStateListResDtoMessage() { Status = 200 };
                try
                {
                    var result = await _mediator.Send(new GetAllOpportunityState(Ids: request.Ids.ToList(), search: "") { grpcReq = null });
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        OpportunityStateResponse OpportunityStateResponse = _mapper.Map<OpportunityStateResponse>(item);
                


                        res.Data.Items.Add(OpportunityStateResponse);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllOpportunityState), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
            {
                var res = new CommonLookupListResDtoMessage() { Status = 200 };
                try
                {
                    List<string> ids = request.Ids.ToList();
                    var result = await _mediator.Send(new GetAllOpportunityState(Ids: ids, search: "") { grpcReq = null });
                    if (result != null) { }
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupResult = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Name
                        };
                        res.Data.Items.Add(lookupResult);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllOpportunityState), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<OpportunityStateResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
            {
                var res = new OpportunityStateResDtoMessage() { Status = 200 };
                try
                {
                    List<string> listIds = new List<string> { request.Id.ToString() };


                    if (!Guid.TryParse(request.Id, out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format " + request.Id);
                    }
                    var req = new GetByIdOpportunityState(Id);


                    var result = await _mediator.Send(req);
                    var pr = _mapper.Map<OpportunityStateResponse>(result);

                    res.Data = pr;
                
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto request, ServerCallContext context)
            {
                var res = new CommonLookupResDtoMessage() { Status = 200 };
                try
                {

                    if (!Guid.TryParse(request.Id, out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format " + request.Id);
                    }
                    var req = new GetByIdOpportunityState(Id);
                    var result = await _mediator.Send(req);

                    res.Data = new CommonLookupResDto()
                    {
                        Id = result.Id,
                        Text = result.Name,
                    };
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<OpportunityStatePageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
            {
                var res = new OpportunityStatePageResDtoMessage() { Status = 200 };
                try
                {
                    var request = new GetPageOpportunityState(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };

                    result.Items.ForEach(item =>
                    {
                        var pr = _mapper.Map<OpportunityStateResponse>(item);

                        res.Data.Items.Add(pr);
                    });


                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var request = new GetPageOpportunityState(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };
                    result?.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupRes = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Name
                        };
                        res.Data.Items.Add(lookupRes);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<OpportunityStateResDtoMessage> Update(UpdateOpportunityStateRequest request, ServerCallContext context)
            {
                var res = new OpportunityStateResDtoMessage() { Status = 200 };
                try
                {
                    if (!Guid.TryParse(request.Id.ToString(), out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format ");
                    }


                    var req = new UpdateOpportunityState(
                        Id: Guid.Parse(request.Id),
                        request.Name
                    
                    );

                    var result = await _mediator.Send(req);

                    OpportunityStateResponse RegisterResponse = _mapper.Map<OpportunityStateResponse>(result);



                    res.Data = RegisterResponse;

                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
            {
                var res = new CommondEmptyResDtoMessage() { Status = 200 };
                try
                {
                    if (!Guid.TryParse(r.Id.ToString(), out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format ");
                    }

                    var req = new DeleteOpportunityState(Id);
                    var result = await _mediator.Send(req);
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityStateServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        }
    }


    