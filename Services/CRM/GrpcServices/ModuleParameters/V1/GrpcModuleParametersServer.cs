using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.crm.moduleparameters.v1;
using App.Grpc.Protobuf.crm.moduleparameters.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using CRM.ModuleParameters.Features.CreatingModuleParameter.V1;
using CRM.ModuleParameters.Features.DeletingModuleParameter.V1;
using CRM.ModuleParameters.Features.GettingAllModuleParameter.V1;
using CRM.ModuleParameters.Features.GettingByIdModuleParameter.V1;
using CRM.ModuleParameters.Features.GettingPageModuleParameter.V1;
using CRM.ModuleParameters.Features.UpdatingModuleParameter.V1;
using CRM.ModuleParameters.Models;

namespace CRM.GrpcServices.ModuleParameters.V1
{
    public class GrpcModuleParametersServer : crmModuleParameter.crmModuleParameterBase
    {
        private readonly ILogger<GrpcModuleParametersServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcModuleParametersServer(ILogger<GrpcModuleParametersServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async Task<ModuleParameterListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
        {
            var response = new ModuleParameterListResDtoMessage() { Status = 200 };
            response.Data = new();

            try
            {
                var result = await _mediator.Send(new GetAllModuleParameter(Ids: null, Search: request.Search) { GrpcReq = request });
                result.Items.ForEach(item =>
                {
                    var salaryStopResDto = _mapper.Map<ModuleParameterResDto>(item);
                    response.Data.Items.Add(salaryStopResDto);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAll(CommonGetAllReqDto request, ServerCallContext context)
        {
            var response = new CommonLookupListResDtoMessage() { Status = 200 };

            try
            {
                var result = await _mediator.Send(new GetAllModuleParameter(Ids: null, Search: request.Search) { GrpcReq = request });
                CommonLookupListResDto commonLookupListResDto = new();
                response.Data = commonLookupListResDto;
                result.Items.ForEach(item =>
                {
                    var lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id?.ToString(),
                        Text = item.Name
                    };
                    response.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<ModuleParameterListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
        {
            var response = new ModuleParameterListResDtoMessage() { Status = 200 };
            response.Data = new();

            try
            {
                var result = await _mediator.Send(new GetAllModuleParameter(Ids: request.Ids.ToList(), Search: ""));
                result.Items.ForEach(item =>
                {
                    var salaryStopResDto = _mapper.Map<ModuleParameterResDto>(item);
                    response.Data.Items.Add(salaryStopResDto);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(f =>
                            {
                                response.Errors.Add(f.Key, string.Join(", ", f.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<CommonLookupListResDtoMessage> LookupGetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
        {
            var response = new CommonLookupListResDtoMessage() { Status = 200 };
            response.Data = new();

            try
            {
                List<string> ids = request.Ids.ToList();
                var result = await _mediator.Send(new GetAllModuleParameter(Ids: ids, Search: ""));
                result?.Items.ForEach(item =>
                {
                    var lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id?.ToString(),
                        Text = item.Name
                    };
                    response.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<ModuleParameterResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var response = new ModuleParameterResDtoMessage() { Status = 200 };

            try
            {
                List<string> listIds = new List<string> { request.Id.ToString() };
                if (!Guid.TryParse(request.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + request.Id);
                }
                var req = new GetByIdModuleParameter(Id);
                var result = await _mediator.Send(req);
                var salaryStopResDto = _mapper.Map<ModuleParameterResDto>(result);
                response.Data = salaryStopResDto;
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);

                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<CommonLookupResDtoMessage> LookupGetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var response = new CommonLookupResDtoMessage() { Status = 200 };

            try
            {
                if (!Guid.TryParse(request.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + request.Id);
                }
                var req = new GetByIdModuleParameter(Id);
                var result = await _mediator.Send(req);
                response.Data = new CommonLookupResDto()
                {
                    Id = result.Id?.ToString(),
                    Text = result.Name
                };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);

                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<ModuleParameterPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var response = new ModuleParameterPageResDtoMessage() { Status = 200 };

            try
            {
                var req = new GetPageModuleParameter(null, request.Search) { GrpcReq = request };
                var result = await _mediator.Send(req);
                response.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    var salaryStopResDto = _mapper.Map<ModuleParameterResDto>(item);
                    response.Data.Items.Add(salaryStopResDto);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<CommonLookupPageResDtoMessage> LookupGetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var response = new CommonLookupPageResDtoMessage() { Status = 200 };

            try
            {
                var req = new GetPageModuleParameter(null, request.Search) { GrpcReq = request };
                var result = await _mediator.Send(req);
                response.Data = new() { PageInfo = result.PageInfo };
                result?.Items.ForEach(item =>
                {
                    var lookupRes = new CommonLookupResDto()
                    {
                        Id = item.Id?.ToString(),
                        Text = item.Name
                    };
                    response.Data.Items.Add(lookupRes);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<ModuleParameterResDtoMessage> Add(CreateModuleParameterReqDto request, ServerCallContext context)
        {
            var response = new ModuleParameterResDtoMessage() { Status = 200, Title = "Created Successfully" };

            try
            {
                var req = new CreateModuleParameter(
                    Name: request.Name,
                    Value: request.Value,
                    Description: request.Description,
                    ValueType: (ValueTypeModel)request.ValueType
                    );

                var result = await _mediator.Send(req);
                var salaryStopResDto = _mapper.Map<ModuleParameterResDto>(result);
                response.Data = salaryStopResDto;
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<ModuleParameterResDtoMessage> Update(UpdateModuleParameterReqDto request, ServerCallContext context)
        {
            var response = new ModuleParameterResDtoMessage() { Status = 200, Title = "Updated Successfully" };

            try
            {
                if (!Guid.TryParse(request.Id.ToString(), out Guid Id)) throw new ValidationException("Id is invalid format ");

                var req = new UpdateModuleParameter(
                    Id: Guid.Parse(request.Id),
                    Name: request.Name,
                    Value: request.Value,
                    Description: request.Description,
                    ValueType: (ValueTypeModel)request.ValueType
                );

                var result = await _mediator.Send(req);
                var salaryStopResDto = _mapper.Map<ModuleParameterResDto>(result);
                response.Data = salaryStopResDto;
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var response = new CommondEmptyResDtoMessage() { Status = 200, Title = "Deleted Successfully" };

            try
            {
                if (!Guid.TryParse(request.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + request.Id);
                }

                var req = new DeleteModuleParameter(Id);
                var result = await _mediator.Send(req);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }

        public override async Task<CommondEmptyResDtoMessage> DeleteAllForDevPurposeOnly(CommonActionParameterlessReqDto request, ServerCallContext context)
        {
            var response = new CommondEmptyResDtoMessage() { Status = 200, Title = "Deleted Successfully" };

            try
            {
                await _mediator.Send(new DeleteAllForDevPurposeOnlyModuleParameter());
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcModuleParametersServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    response.Status = details.StatusCode;
                    response.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errors = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errors)!.ToList()
                            .ForEach(e =>
                            {
                                response.Errors.Add(e.Key, string.Join(", ", e.Value));
                            });
                    }
                    else
                        response.Errors.Add(details.Title, details.Detail);
                }
                else
                    response.Errors.Add("ex", ex.Message);
            }
            return response;
        }
    }

    public class GrpcModuleParameterServer : GrpcModuleParametersServer
    {
        public GrpcModuleParameterServer(ILogger<GrpcModuleParametersServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
            : base(logger, httpContextAccessor, mediator, mapper)
        {
        }
    }
}
