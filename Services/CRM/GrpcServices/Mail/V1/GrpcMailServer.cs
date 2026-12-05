using Grpc.Core;
using MediatR;
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.Mail.Features.CreatingMail.V1;

using App.Grpc.Protobuf.CRM.Mail.v1.DTO;

namespace CRM.GrpcServices2.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using CRM.Mail.Features.GettingAllMail.V1;
    using CRM.Mail.Features;
    using CRM.Mail.Features.CreatingMail.V1;
    using CRM.Mails.Features.DeletingMail.V1;
    using CRM.Mail.Features.GettingByIdMail.V1;
    using CRM.Mail.Features.GettingPageMails.V1;
    using CRM.Mail.Features.UpdatingMail.V1;
    using App.Grpc.Protobuf.CRM.Mail.v1;

    using Mapster;
    using System.Globalization;
    using Google.Protobuf.WellKnownTypes;
    using BuildingBlocks.UtilsExtensions;
    

    public class GrpcMailServer : CRMMails.CRMMailsBase
    {
        private readonly ILogger<GrpcMailServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcMailServer(ILogger<GrpcMailServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        
        public override async Task<MailListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new MailListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllMail(Ids: null, search: "") { grpcReq = r });
                res.Data = new();
                result.Items.ForEach(item =>
                {

                    var pr = new MailResponse()
                    {


                    };
                           pr=   _mapper.Map<MailResponse>(item);
                        if (item.AcceptDate is not null)
       {

           pr.AcceptDate =  item.AcceptDate.Value.ToProtobufTimestampForceUtc(); 
       }
       if (item.FinishDate is not null)
       {

           pr.FinishDate = item.FinishDate.Value.ToProtobufTimestampForceUtc();
       }
                      
                   

                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<MailResDtoMessage> Add(CreateMailRequest r, ServerCallContext context)
        {
            var res = new MailResDtoMessage() { Status = 200 };
            try
            {

                //var req= _mapper.Map<CreateMail>( r);

                var req = new CreateMail(
        r.TaskId.String_To_guid_OrNull(),
        r.Subject,
        r.FromUserId.String_To_guid_OrNull(),
        r.ToUserId.String_To_guid_OrNull(),
        r.IsAccepted,
        r.AcceptedBy.String_To_guid_OrNull(),
        r.AcceptDate?.ToDateTime() , // Convert Google Timestamp to DateTime
        r.IsFinished,
        r.FinishedBy.String_To_guid_OrNull(),
        r.FinishDate?.ToDateTime()  // Convert Google Timestamp to DateTime
    );
                //var req = new CreateMail(r.Code, r.Description, r.ArabicDescription, r.Email, r.Phone, r.Fax, r.Url, r.Address, r.CityId, r.Note, r.MailTypeId, r.SectorId, r.TotalEmployees, ((decimal)r.AnnualRevenue), r.OwnerName, r.BoardChairmanName, r.HrdirectorName, r.SalesDirectorName, r.ChiefExecutiveOfficerName, r.TrainingDirectorName, r.ServiceSupportDirectorName, r.FinancialDirectorName, r.ItdirectorName, r.OperationsDirectorName, r.Environment, r.LocationOnMap);
                var result = await _mediator.Send(req);
                MailResponse activityResponse = _mapper.Map<MailResponse>(result);
                activityResponse.AcceptDate = result.AcceptDate!.Value.ToProtobufTimestampForceUtc();
                activityResponse.FinishDate = result.FinishDate!.Value.ToProtobufTimestampForceUtc();
                res.Data = activityResponse;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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
                var req = new DeleteMail(Id);
                var result = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<MailListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new MailListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllMail(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    // var pr = new MailResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,

                    //   ArabicDescription=item.ArabicDescription, 
                    //   Code = item.Code  
                    // };
                    var pr = _mapper.Map<MailResponse>(item);
                        
                        if (item.AcceptDate is not null)
       {

           pr.AcceptDate =  item.AcceptDate.Value.ToProtobufTimestampForceUtc(); 
       }
       if (item.FinishDate is not null)
       {

           pr.FinishDate = item.FinishDate.Value.ToProtobufTimestampForceUtc();
       }
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<MailResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new MailResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdMail(Id);
                var result = await _mediator.Send(req);
                MailResponse pr = _mapper.Map<MailResponse>(result);
                if (result.AcceptDate is not null)
                {

                    pr.AcceptDate = result.AcceptDate.Value.ToProtobufTimestampForceUtc();
                }
                if (result.FinishDate is not null)
                {

                    pr.FinishDate = result.FinishDate.Value.ToProtobufTimestampForceUtc();
                }
                res.Data = pr;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async Task<MailPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new MailPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageMails(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    // var pr = new MailResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,

                    //     ArabicDescription = item.ArabicDescription,
                    //     Code = item.Code
                    // };
                    var pr = _mapper.Map<MailResponse>(item);
                    if (item.AcceptDate is not null)
                    {

                        pr.AcceptDate = item.AcceptDate.Value.ToProtobufTimestampForceUtc();
                    }
                    if (item.FinishDate is not null)
                    {

                        pr.FinishDate = item.FinishDate.Value.ToProtobufTimestampForceUtc();
                    }
                    res.Data.Items.Add(pr);
                });


            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllMail(Ids: null, search: r.Search) { grpcReq = r });
                CommonLookupListResDto commonLookupListResDto = new();
                res.Data = commonLookupListResDto;
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Subject
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllMail(Ids: ids, search: "") { grpcReq = null });
                if (result != null) { }
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Subject
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var req = new GetByIdMail(Id);
                var result = await _mediator.Send(req);

                res.Data = new CommonLookupResDto()
                {
                    Id = result.Id.ToString(),
                    Text = result.Subject,
                };

            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var request = new GetPageMails(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };
                result?.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupRes = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Subject
                    };
                    res.Data.Items.Add(lookupRes);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async Task<MailResDtoMessage> Update(UpdateMailRequest r, ServerCallContext context)
        {
            var res = new MailResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                //var req = new UpdateMail(Id, r.Code, r.Description, r.ArabicDescription, r.Email, r.Phone, r.Fax, r.Url, r.Address, r.CityId, r.Note, r.MailTypeId, r.SectorId, r.TotalEmployees, ((decimal)r.AnnualRevenue), r.OwnerName, r.BoardChairmanName, r.HrdirectorName, r.SalesDirectorName, r.ChiefExecutiveOfficerName, r.TrainingDirectorName, r.ServiceSupportDirectorName, r.FinancialDirectorName, r.ItdirectorName, r.OperationsDirectorName, r.Environment, r.LocationOnMap);

                var req = new UpdateMail(Id,
r.TaskId.String_To_guid_OrNull(),
r.Subject,
r.FromUserId.String_To_guid_OrNull(),
r.ToUserId.String_To_guid_OrNull(),
r.IsAccepted,
r.AcceptedBy.String_To_guid_OrNull(),
r.AcceptDate?.ToDateTime(), // Convert Google Timestamp to DateTime
r.IsFinished,
r.FinishedBy.String_To_guid_OrNull(),
r.FinishDate?.ToDateTime()  // Convert Google Timestamp to DateTime
);
                //var req = _mapper.Map<UpdateMail>(r);
                var result = await _mediator.Send(req);
                MailResponse activityResponse = _mapper.Map<MailResponse>(result);
                activityResponse.AcceptDate = result.AcceptDate!.Value.ToProtobufTimestampForceUtc();
                activityResponse.FinishDate = result.FinishDate!.Value.ToProtobufTimestampForceUtc();
                res.Data = activityResponse;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


        public override async Task<MailResDtoMessage> Accept(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new MailResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(request.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " +request.Id);
                }
                var req = new AcceptMail(Id);
                var result = await _mediator.Send(req);
                MailResponse pr = _mapper.Map<MailResponse>(result);
                if (result.AcceptDate is not null)
                {

                    pr.AcceptDate = result.AcceptDate.Value.ToUniversalTime().ToProtobufTimestampForceUtc();
                }
                if (result.FinishDate is not null)
                {

                    pr.FinishDate = result.FinishDate.Value.ToUniversalTime().ToProtobufTimestampForceUtc();
                }
                res.Data = pr;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMailServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
