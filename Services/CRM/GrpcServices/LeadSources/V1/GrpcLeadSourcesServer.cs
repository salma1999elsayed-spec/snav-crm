using Grpc.Core;
using MediatR;

using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Exceptions;
using BuildingBlocks;

using CRM.Leads.Features.GettingAllLead.V1;
using CRM.GrpcServices2.V1;

using CRM.Leads.Features.GettingPageLead.V1;
using CRM.Leads.Features.GettingAllByIdLead.V1;

using CRM.LeadsSource.Features.GettingAllLeadSource.V1;
using App.Grpc.Protobuf.CRM.LeadSource.v1.DTO;
using App.Grpc.Protobuf.CRM.LeadSource.v1;
using CRM.LeadsSource.Features.CreatingLeadSource.V1;
using CRM.LeadsSource.Features.UpdatingLeadSource.V1;
using CRM.LeadsSource.Features.GettingByIdLeadSource.V1;
using CRM.LeadsSource.Features.DeletingLeadSource.V1;

namespace CRM.GrpcServices.LeadSources.V1
{
    

    public class GrpcLeadSourceServer: CRMLeadSources.CRMLeadSourcesBase
    {
        private readonly ILogger<GrpcLeadSourceServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcLeadSourceServer(ILogger<GrpcLeadSourceServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async Task<LeadSourceListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new LeadSourceListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllLeadSource(Ids:null, search:"") );
                res.Data = new();
                result.Items.ForEach(item =>
                {
                  

                    var pr = _mapper.Map<App.Grpc.Protobuf.CRM.LeadSource.v1.DTO.LeadSourceResponse>(item);

                    pr.Description= item.Description;
                    res.Data.Items.Add(pr);

                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LeadSourceResDtoMessage> Add(CreateLeadSourceRequest r, ServerCallContext context)
        {
            var res = new LeadSourceResDtoMessage() { Status = 200 };
            try
            {

                //var req= _mapper.Map<CreateContact>( r);
                //var req = new CreateLead(r.Code,r.ArabicDescription,r.);
                var req =  new CreateLeadSource(
                Code: r.Code,
                Description: r.Description,
                ArabicDescription: r.ArabicDescription
                    );
                var result = await _mediator.Send(req);
                var LeadSourceResponse = _mapper.Map<LeadSourceResponse>(result);
                res.Data = LeadSourceResponse;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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
            var res = new CommondEmptyResDtoMessage() { Status = 200, Title="Successfully deleted" };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new DeleteLeadSource(Id);
                var result = await _mediator.Send(req);
               

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LeadSourceListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new LeadSourceListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllLeadSource(Ids:r.Ids.ToList(), search:""));
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    
                    var pr = _mapper.Map<LeadSourceResponse>(item);
                  
                        pr.Description = item.Description;
                    
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LeadSourceResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new LeadSourceResDtoMessage() { Status = 200 };
            try
            {
                // List<string> listIds = ["ids","ids"] //System.Guid.Parse(r.Id);
                List<string> listIds = new List<string> { r.Id.ToString() };


                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdLeadSource(Id:Id);


                var result = await _mediator.Send(req);
                var pr = _mapper.Map<LeadSourceResponse>(result);

                pr.Description = result.Description;

                res.Data=pr;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async Task<LeadSourcePageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new LeadSourcePageResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CRM.LeadsSource.Features.GettingPageLeadSource.V1.GetPageLeadSources(r));
                res.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    
                    var pr = _mapper.Map<LeadSourceResponse>(item);

                    pr.Description = item.Description;


                    res.Data.Items.Add(pr);
                });


            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllLeadSource(Ids:null, search:""));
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllLeadSource(Ids: ids, search: "") );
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var req = new GetAllByIdLead(Id);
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new CRM.LeadsSource.Features.GettingPageLeadSource.V1.GetPageLeadSources(r));
                res.Data = new() { PageInfo = result.PageInfo };
                result?.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupRes = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description ?? item.ArabicDescription
                    };
                    res.Data.Items.Add(lookupRes);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async Task<LeadSourceResDtoMessage> Update(UpdateLeadSourceRequest r, ServerCallContext context)
        {
            var res = new LeadSourceResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }


                var req = new UpdateLeadSource(
                Id: Guid .Parse(r.Id),
                Code: r.Code,
                Description: r.Description,
                ArabicDescription: r.ArabicDescription
               
                    );
                //var req = _mapper.Map<UpdateContact>(r);
                var result = await _mediator.Send(req);


                var LeadsResponse = _mapper.Map<LeadSourceResponse>(result);

                res.Data = LeadsResponse;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadSourceServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

    public class GrpcLeadSourcesServer : GrpcLeadSourceServer
    {
        public GrpcLeadSourcesServer(ILogger<GrpcLeadSourceServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
            : base(logger, httpContextAccessor, mediator, mapper)
        {
        }
    }
}
