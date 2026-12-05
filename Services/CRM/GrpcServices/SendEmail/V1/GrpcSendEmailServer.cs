

    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using Grpc.Core;
    using MediatR;
    using App.Grpc.Protobuf.crm.sendemail.v1;
    using App.Grpc.Protobuf.crm.sendemail.v1.DTO;
    using CRM.SendEmail.Features.CreatingSendEmail.V1;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.SendEmail.Features.GettingAllSendEmail.V1;
    using CRM.SendEmail.Features.GettingByIdSendEmail.V1;
    using CRM.SendEmail.Features.GettingPageSendEmail.V1;


    namespace CRM.GrpcServices.SendEmail.V1
    {
        public class GrpcSendEmailServer : CRMSendEmail.CRMSendEmailBase
        {
            private readonly ILogger<GrpcSendEmailServer> _logger;
            private readonly IMediator _mediator;
            private readonly IMapper _mapper;

            public GrpcSendEmailServer(ILogger<GrpcSendEmailServer> logger, IMediator mediator, IMapper mapper)
            {
                _logger = logger;
                _mediator = mediator;
                _mapper = mapper;
            }


            public override async Task<SendEmailResDtoMessage> Add(CreateSendEmailRequest request, ServerCallContext context)
            {
                var res = new SendEmailResDtoMessage { Status = 200, Title = "Successfully Added" };
                try
                {
                    
                    var req = new CreateSendEmail(
                        request.Name,
                        request.Subject,
                        request.Email,
                        request.Body,
                        request.Type

                        );
                    var result = await _mediator.Send(req);

                    SendEmailResponse SendEmailResponse = _mapper.Map<SendEmailResponse>(result);
                    
                    res.Data = SendEmailResponse;
                    
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                        context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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


            public override async Task<SendEmailListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
            {
                var res = new SendEmailListResDtoMessage() { Status = 200 };
                res.Data = new();

                try
                {
                    var result = await _mediator.Send(new GetAllSendEmail(Ids: null, search: request.Search) { grpcReq = request });
                
                    result.Items.ForEach(item =>
                    {
                        SendEmailResponse SendEmailResponse = new();

                        SendEmailResponse =_mapper.Map<SendEmailResponse>(item);

                        res.Data.Items.Add(SendEmailResponse);
                        

                    });

                    

                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var result = await _mediator.Send(new GetAllSendEmail(Ids: null, search: ""));
                    CommonLookupListResDto commonLookupListResDto = new();
                    res.Data = commonLookupListResDto;
                    result.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupResult = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Email,
                        };
                        res.Data.Items.Add(lookupResult);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<SendEmailListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
            {
                var res = new SendEmailListResDtoMessage() { Status = 200 };
                try
                {
                    var result = await _mediator.Send(new GetAllSendEmail(Ids: request.Ids.ToList(), search: "") { grpcReq = null });
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        SendEmailResponse SendEmailResponse = _mapper.Map<SendEmailResponse>(item);
                


                        res.Data.Items.Add(SendEmailResponse);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllSendEmail), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var result = await _mediator.Send(new GetAllSendEmail(Ids: ids, search: "") { grpcReq = null });
                    if (result != null) { }
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupResult = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Email
                        };
                        res.Data.Items.Add(lookupResult);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllSendEmail), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<SendEmailResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
            {
                var res = new SendEmailResDtoMessage() { Status = 200 };
                try
                {
                    List<string> listIds = new List<string> { request.Id.ToString() };


                    if (!Guid.TryParse(request.Id, out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format " + request.Id);
                    }
                    var req = new GetByIdSendEmail(Id);


                    var result = await _mediator.Send(req);
                    var pr = _mapper.Map<SendEmailResponse>(result);

                    res.Data = pr;
                
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var req = new GetByIdSendEmail(Id);
                    var result = await _mediator.Send(req);

                    res.Data = new CommonLookupResDto()
                    {
                        Id = result.Id,
                        Text = result.Email,
                    };
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<SendEmailPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
            {
                var res = new SendEmailPageResDtoMessage() { Status = 200 };
                try
                {
                    var request = new GetPageSendEmail(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };

                    result.Items.ForEach(item =>
                    {
                        var pr = _mapper.Map<SendEmailResponse>(item);

                        res.Data.Items.Add(pr);
                    });


                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var request = new GetPageSendEmail(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };
                    result?.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupRes = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Email
                        };
                        res.Data.Items.Add(lookupRes);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcSendEmailServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


    