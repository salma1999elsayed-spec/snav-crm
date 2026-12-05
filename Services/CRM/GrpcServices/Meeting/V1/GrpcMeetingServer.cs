

    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using Grpc.Core;
    using MediatR;
    using App.Grpc.Protobuf.crm.meeting.v1;
    using App.Grpc.Protobuf.crm.meeting.v1.DTO;
    using CRM.Meeting.Features.CreatingMeeting.V1;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.Meeting.Features.DeletingMeeting.V1;
    using CRM.Meeting.Features.GettingAllMeeting.V1;
    using CRM.Meeting.Features.GettingByIdMeeting.V1;
    using CRM.Meeting.Features.GettingPageMeeting.V1;
    using CRM.Meeting.Features.UpdatingMeeting.V1;


    namespace CRM.GrpcServices.Meeting.V1
    {
        public class GrpcMeetingServer : CRMMeeting.CRMMeetingBase
        {
            private readonly ILogger<GrpcMeetingServer> _logger;
            private readonly IMediator _mediator;
            private readonly IMapper _mapper;

            public GrpcMeetingServer(ILogger<GrpcMeetingServer> logger, IMediator mediator, IMapper mapper)
            {
                _logger = logger;
                _mediator = mediator;
                _mapper = mapper;
            }


            public override async Task<MeetingResDtoMessage> Add(CreateMeetingRequest request, ServerCallContext context)
            {
                var res = new MeetingResDtoMessage { Status = 200, Title = "Successfully Added" };
                try
                {
                    
                    // CreateMeeting takes these three as required — Guid, DateTime, DateTime, none
                    // of them nullable — so unlike Activity or Task there is no "not set" to pass
                    // through. A timestamp that was not sent arrives null and an id that was not
                    // sent arrives "", and reading them threw NullReferenceException and
                    // FormatException respectively. Both came back as an unexplained failure.
                    // Said plainly instead; ValidationException is what the servers here throw for
                    // bad input and the catch below turns it into a proper status and message.
                    if (request.From is null) { throw new ValidationException("From is required"); }
                    if (request.To is null) { throw new ValidationException("To is required"); }
                    if (!Guid.TryParse(request.ContactId, out var contactId) || contactId == Guid.Empty)
                    {
                        throw new ValidationException("ContactId is required");
                    }

                    var req = new CreateMeeting(
                        request.Title,
                        request.Description,
                        contactId,
                        request.From.ToDateTime(),
                        request.To.ToDateTime(),
                        request.MeetingUrl

                        );
                    var result = await _mediator.Send(req);

                    MeetingResponse MeetingResponse = _mapper.Map<MeetingResponse>(result);
                    
                    res.Data = MeetingResponse;
                    
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                        context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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


            public override async Task<MeetingListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
            {
                var res = new MeetingListResDtoMessage() { Status = 200 };
                res.Data = new();

                try
                {
                    var result = await _mediator.Send(new GetAllMeeting(Ids: null, search: request.Search));
                
                    result.Items.ForEach(item =>
                    {
                        MeetingResponse MeetingResponse = new();

                        MeetingResponse =_mapper.Map<MeetingResponse>(item);

                    
                    


                        res.Data.Items.Add(MeetingResponse);
                        

                    });

                    

                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var result = await _mediator.Send(new GetAllMeeting(Ids: null, search: ""));
                    CommonLookupListResDto commonLookupListResDto = new();
                    res.Data = commonLookupListResDto;
                    result.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupResult = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Title,
                        };
                        res.Data.Items.Add(lookupResult);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<MeetingListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto request, ServerCallContext context)
            {
                var res = new MeetingListResDtoMessage() { Status = 200 };
                try
                {
                    var result = await _mediator.Send(new GetAllMeeting(Ids: request.Ids.ToList(), search: "") { grpcReq = null });
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        MeetingResponse MeetingResponse = _mapper.Map<MeetingResponse>(item);
                


                        res.Data.Items.Add(MeetingResponse);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllMeeting), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var result = await _mediator.Send(new GetAllMeeting(Ids: ids, search: "") { grpcReq = null });
                    if (result != null) { }
                    res.Data = new();
                    result.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupResult = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Title
                        };
                        res.Data.Items.Add(lookupResult);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Reason:{Reason}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GetAllMeeting), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<MeetingResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
            {
                var res = new MeetingResDtoMessage() { Status = 200 };
                try
                {
                    List<string> listIds = new List<string> { request.Id.ToString() };


                    if (!Guid.TryParse(request.Id, out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format " + request.Id);
                    }
                    var req = new GetByIdMeeting(Id);


                    var result = await _mediator.Send(req);
                    var pr = _mapper.Map<MeetingResponse>(result);

                    res.Data = pr;
                
                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var req = new GetByIdMeeting(Id);
                    var result = await _mediator.Send(req);

                    res.Data = new CommonLookupResDto()
                    {
                        Id = result.Id,
                        Text = result.Title,
                    };
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<MeetingPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
            {
                var res = new MeetingPageResDtoMessage() { Status = 200 };
                try
                {
                    var request = new GetPageMeeting(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };

                    result.Items.ForEach(item =>
                    {
                        var pr = _mapper.Map<MeetingResponse>(item);

                        res.Data.Items.Add(pr);
                    });


                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                    var request = new GetPageMeeting(null, r.Search) { grpcReq = r };
                    var result = await _mediator.Send(request);
                    res.Data = new() { PageInfo = result.PageInfo };
                    result?.Items.ForEach(item =>
                    {
                        CommonLookupResDto lookupRes = new CommonLookupResDto()
                        {
                            Id = item.Id,
                            Text = item.Title
                        };
                        res.Data.Items.Add(lookupRes);
                    });
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

            public override async Task<MeetingResDtoMessage> Update(UpdateMeetingRequest request, ServerCallContext context)
            {
                var res = new MeetingResDtoMessage() { Status = 200 };
                try
                {
                    if (!Guid.TryParse(request.Id.ToString(), out Guid Id))
                    {
                        throw new ValidationException("Id is invalid format ");
                    }


                    // Same as Add: all three are required on UpdateMeeting, so say which one is
                    // missing rather than throwing NullReferenceException or FormatException.
                    if (!Guid.TryParse(request.Id, out var meetingId) || meetingId == Guid.Empty)
                    {
                        throw new ValidationException("Id is invalid format " + request.Id);
                    }
                    if (request.From is null) { throw new ValidationException("From is required"); }
                    if (request.To is null) { throw new ValidationException("To is required"); }
                    if (!Guid.TryParse(request.ContactId, out var updateContactId) || updateContactId == Guid.Empty)
                    {
                        throw new ValidationException("ContactId is required");
                    }

                    var req = new UpdateMeeting(
                        Id: meetingId,
                        Title: request.Title,
                        Description: request.Description,
                        ContactId: updateContactId,
                        From: request.From.ToDateTime(),
                        To: request.To.ToDateTime()




                    );

                    var result = await _mediator.Send(req);

                    MeetingResponse RegisterResponse = _mapper.Map<MeetingResponse>(result);



                    res.Data = RegisterResponse;

                }
                catch (Exception ex)
                {

                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

                    var req = new DeleteMeeting(Id);
                    var result = await _mediator.Send(req);
                }
                catch (Exception ex)
                {
                    var details = ex.GetExceptionDetails();
                    _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcMeetingServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


    