

    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using Grpc.Core;
    using MediatR;
    using App.Grpc.Protobuf.crm.department.v1;
    using App.Grpc.Protobuf.crm.department.v1.DTO;
    using CRM.Department.Features.CreatingDepartment.V1;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.Department.Features.DeletingDepartment.V1;
    using CRM.Department.Features.GettingAllDepartment.V1;
    using CRM.Department.Features.GettingByIdDepartment.V1;
    using CRM.Department.Features.GettingPageDepartment.V1;
    using CRM.Department.Features.UpdatingDepartment.V1;


    namespace CRM.GrpcServices.Department.V1
    {
        public class GrpcDepartmentServer : CRMDepartment.CRMDepartmentBase
        {
            private readonly ILogger<GrpcDepartmentServer> _logger;
            private readonly IMediator _mediator;
            private readonly IMapper _mapper;

            public GrpcDepartmentServer(ILogger<GrpcDepartmentServer> logger, IMediator mediator, IMapper mapper)
            {
                _logger = logger;
                _mediator = mediator;
                _mapper = mapper;
            }


            public override async Task<DepartmentResDtoMessage> Add(CreateDepartmentRequest request, ServerCallContext context)
            {
                var res = new DepartmentResDtoMessage { Status = 200, Title = "Successfully Added" };
                try
                {
                    
                    var req = new CreateDepartment(
                        request.Name,
                        request.ManagerUserId

                        );
                    var result = await _mediator.Send(req);

                    DepartmentResponse DepartmentResponse = _mapper.Map<DepartmentResponse>(result);
                    
                    res.Data = DepartmentResponse;
                    
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                        context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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


            public override async Task<DepartmentListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
            {
                var res = new DepartmentListResDtoMessage() { Status = 200 };
                res.Data = new();

                try
                {
                    var result = await _mediator.Send(new GetAllDepartment(Ids: null, search: request.Search));
                
                    result.Items.ForEach(item =>
                    {
                        DepartmentResponse DepartmentResponse = new();

                        DepartmentResponse =_mapper.Map<DepartmentResponse>(item);

                    
                    


                        res.Data.Items.Add(DepartmentResponse);
                        

                    });

                    

                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var result = await _mediator.Send(new GetAllDepartment(Ids: null, search: ""));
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
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<DepartmentListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
            {
                var res = new DepartmentListResDtoMessage() { Status = 200 };
                try
                {
                    var result = await _mediator.Send(new GetAllDepartment(Ids: request.Ids.ToList(), search: "") { grpcReq = null });
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        DepartmentResponse DepartmentResponse = _mapper.Map<DepartmentResponse>(item);
                


                        res.Data.Items.Add(DepartmentResponse);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllDepartment), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var result = await _mediator.Send(new GetAllDepartment(Ids: ids, search: "") { grpcReq = null });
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
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllDepartment), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<DepartmentResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
            {
                var res = new DepartmentResDtoMessage() { Status = 200 };
                try
                {
                    List<string> listIds = new List<string> { request.Id.ToString() };


                    if (!Guid.TryParse(request.Id, out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format " + request.Id);
                    }
                    var req = new GetByIdDepartment(Id);


                    var result = await _mediator.Send(req);
                    var pr = _mapper.Map<DepartmentResponse>(result);

                    res.Data = pr;
                
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var req = new GetByIdDepartment(Id);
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
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<DepartmentPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
            {
                var res = new DepartmentPageResDtoMessage() { Status = 200 };
                try
                {
                    var request = new GetPageDepartment(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };

                    result.Items.ForEach(item =>
                    {
                        var pr = _mapper.Map<DepartmentResponse>(item);

                        res.Data.Items.Add(pr);
                    });


                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var request = new GetPageDepartment(null, r.Search) { grpcReq = r };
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
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<DepartmentResDtoMessage> Update(UpdateDepartmentRequest request, ServerCallContext context)
            {
                var res = new DepartmentResDtoMessage() { Status = 200 };
                try
                {
                    if (!Guid.TryParse(request.Id.ToString(), out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format ");
                    }


                    var req = new UpdateDepartment(
                        Id: Guid.Parse(request.Id),
                        Name: request.Name,
                        ManagerUserId: request.ManagerUserId.String_To_guid()

                    );

                    var result = await _mediator.Send(req);

                    DepartmentResponse RegisterResponse = _mapper.Map<DepartmentResponse>(result);



                    res.Data = RegisterResponse;

                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

                    var req = new DeleteDepartment(Id);
                    var result = await _mediator.Send(req);
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDepartmentServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


    