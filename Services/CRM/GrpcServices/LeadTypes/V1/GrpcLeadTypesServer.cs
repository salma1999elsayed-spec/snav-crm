using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.LeadType.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.LeadsType.Features.GettingPageLeadType.V1;
using CRM.LeadType.Features.CreatingLeadType.V1;
using CRM.LeadType.Features.GettingAllLeadType.V1;
using CRM.LeadType.Features.GettingByIdLeadType.V1;
using CRM.LeadType.Features.UpdatingLeadType.V1;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.LeadTypes.V1
{
    public class GrpcLeadTypesServer :App.Grpc.Protobuf.CRM.LeadType.v1.CRMLeadTypes.CRMLeadTypesBase
    {
        private readonly ILogger<GrpcLeadTypesServer> _logger;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly IMediator _mediator;
    private readonly IMapper _mapper;

    public GrpcLeadTypesServer(ILogger<GrpcLeadTypesServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
    {
        _logger = logger;
        _httpContextAccessor = httpContextAccessor;
        _mediator = mediator;
        _mapper = mapper;
    }

    public override async Task<LeadTypeListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
    {
        var res = new LeadTypeListResDtoMessage() { Status = 200 };
        try
        {
            var result = await _mediator.Send(new GetAllLeadType(Ids: null, search: ""));
            res.Data = new();
            result.Items.ForEach(item =>
            {


                var pr = _mapper.Map<LeadTypeResponse>(item);

                pr.Description = item.Description;
                res.Data.Items.Add(pr);

            });
        }
        catch (Exception ex)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

    public override async Task<LeadTypeResDtoMessage> Add(CreateLeadTypeRequest r, ServerCallContext context)
    {
        var res = new LeadTypeResDtoMessage() { Status = 200 };
        try
        {

            //var req= _mapper.Map<CreateContact>( r);
            //var req = new CreateLead(r.Code,r.ArabicDescription,r.);
            var req = new CreateLeadType(
            Code: r.Code,
            Description: r.Description,
            ArabicDescription: r.ArabicDescription
                );
            var result = await _mediator.Send(req);
            var LeadTypeResponse = _mapper.Map<LeadTypeResponse>(result);
            res.Data = LeadTypeResponse;

        }
        catch (Exception ex)
        {

            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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
        var res = new CommondEmptyResDtoMessage() { Status = 200, Title = "Successfully deleted" };
        try
        {
            if (!Guid.TryParse(r.Id, out Guid Id))
            {
                throw new ValidationException("Id is invalid format " + r.Id);
            }
            var req = new DeleteLeadType(Id);
            var result = await _mediator.Send(req);

        }
        catch (Exception ex)
        {

            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

    public override async Task<LeadTypeListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
    {

        var res = new LeadTypeListResDtoMessage() { Status = 200 };
        try
        {
            var result = await _mediator.Send(new GetAllLeadType(Ids: r.Ids.ToList(), search: ""));
            res.Data = new();
            result.Items.ForEach(item =>
            {

                var pr = _mapper.Map<LeadTypeResponse>(item);

                pr.Description = item.Description;

                res.Data.Items.Add(pr);
            });
        }
        catch (Exception ex)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

    public override async Task<LeadTypeResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
    {
        var res = new LeadTypeResDtoMessage() { Status = 200 };
        try
        {
            // List<string> listIds = ["ids","ids"] //System.Guid.Parse(r.Id);
            List<string> listIds = new List<string> { r.Id.ToString() };


            if (!Guid.TryParse(r.Id, out Guid Id))
            {
                throw new ValidationException("Id is invalid format " + r.Id);
            }
            var req = new GetByIdLeadType(Id: Id);


            var result = await _mediator.Send(req);
            var pr = _mapper.Map<LeadTypeResponse>(result);
            pr.ArabicDescription = result.ArabicDescription;
            pr.Code = result.Code;
            pr.Description = result.Description;

            res.Data = pr;

        }
        catch (Exception ex)
        {

            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
    public override async Task<LeadTypePageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
    {
        var res = new LeadTypePageResDtoMessage() { Status = 200 };
        try
        {
            var request = new GetPageLeadType(null, r.Search) { grpcReq = r };
            var result = await _mediator.Send(request);
            res.Data = new() { PageInfo = result.PageInfo };

            result.Items.ForEach(item =>
            {

                var pr = _mapper.Map<LeadTypeResponse>(item);

                pr.Description = item.Description;


                res.Data.Items.Add(pr);
            });


        }
        catch (Exception ex)
        {

            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
            var result = await _mediator.Send(new GetAllLeadType(Ids: null, search: ""));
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
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
            var result = await _mediator.Send(new GetAllLeadType(Ids: ids, search: ""));
            if (result != null) { }
            res.Data = new();
            result.Items.ForEach(item =>
            {
                CommonLookupResDto lookupResult = new CommonLookupResDto()
                {
                    Id = item.Description.ToString(),
                    Text = item.ArabicDescription.ToString()
                };
                res.Data.Items.Add(lookupResult);
            });
        }
        catch (Exception ex)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
            var req = new GetByIdLeadType(Id);
            var result = await _mediator.Send(req);

            res.Data = new CommonLookupResDto()
            {
                Id = result.Id.ToString(),
                Text = result.ArabicDescription,
            };

        }
        catch (Exception ex)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
            var request = new GetPageLeadType(null, r.Search) { grpcReq = r };
            var result = await _mediator.Send(request);
            res.Data = new() { PageInfo = result.PageInfo };
            result?.Items.ForEach(item =>
            {
                CommonLookupResDto lookupRes = new CommonLookupResDto()
                {
                    Id = item.Id.ToString(),
                    Text = item.ArabicDescription
                };
                res.Data.Items.Add(lookupRes);
            });
        }
        catch (Exception ex)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



    public override async Task<LeadTypeResDtoMessage> Update(UpdateLeadTypeRequest r, ServerCallContext context)
    {
        var res = new LeadTypeResDtoMessage() { Status = 200 };
        try
        {
            if (!Guid.TryParse(r.Id, out Guid Id))
            {
                throw new ValidationException("Id is invalid format ");
            }


            var req = new UpdateLeadType(
            Id: Guid.Parse(r.Id),
            Code: r.Code,
            Description: r.Description,
            ArabicDescription: r.ArabicDescription

                );
            //var req = _mapper.Map<UpdateContact>(r);
            var result = await _mediator.Send(req);


            var LeadsStateResponse = _mapper.Map<LeadTypeResponse>(result);

            res.Data = LeadsStateResponse;
        }
        catch (Exception ex)
        {

            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadTypesServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

