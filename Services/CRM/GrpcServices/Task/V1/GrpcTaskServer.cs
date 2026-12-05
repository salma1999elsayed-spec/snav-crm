using Grpc.Core;
using MediatR;
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.Task.Features.CreatingTask.V1;

using App.Grpc.Protobuf.CRM.Task.v1.DTO;

namespace CRM.GrpcServices2.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using CRM.Task.Features.GettingAllTask.V1;
    using CRM.Task.Features;
    using CRM.Task.Features.CreatingTask.V1;
    using CRM.Tasks.Features.DeletingTask.V1;
    using CRM.Task.Features.GettingByIdTask.V1;
    using CRM.Task.Features.GettingPageTasks.V1;
    using CRM.Task.Features.UpdatingTask.V1;
    using CRM.Task.Features.LoggingACall.V1;
    using CRM.Task.Features.GettingCalendar.V1;
    using CRM.Task.Features.GettingActivityTimeline.V1;
    using App.Grpc.Protobuf.CRM.Task.v1;

    using Mapster;
    using System.Globalization;
    using BuildingBlocks.UtilsExtensions;
    using App.Grpc.Protobuf.CRM.Opportunity.v1.DTO;
    using App.Grpc.Protobuf.CRM.Activity.v1.DTO;

    public class GrpcTaskServer : CRMTasks.CRMTasksBase
    {
        private readonly ILogger<GrpcTaskServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcTaskServer(ILogger<GrpcTaskServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        /// <summary>proto3 sends an unset string as "", which must reach the command as "not sent".</summary>
        private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

        public override async Task<TaskListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new TaskListResDtoMessage() { Status = 200 };
            try
            {
                // GetAllTask can narrow to one lead, but the generic filters cannot do it for it:
                // ApplyFilters handles Guid columns, not Guid? ones like LeadId, and skips them
                // silently — so a "LeadId" filter used to return every task. Read it here instead.
                Guid? leadId = r.Filters != null && r.Filters.TryGetValue("LeadId", out var leadFilter)
                    ? leadFilter.Value.String_To_guid_OrNull()
                    : null;
                var item = await _mediator.Send(new GetAllTask(Ids: null, search: "", LeadId: leadId) { grpcReq = r });
                res.Data = new();
                item.Items.ForEach(item =>
                {
                    var pr = new TaskResponse()
                    {


                    };
                    pr = _mapper.Map<TaskResponse>(item);
                    if (item.DeliveryDate is not null)
                    {

                        pr.DeliveryDate = item.DeliveryDate.Value.ToProtobufTimestampForceUtc();
                    }
                
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<TaskResDtoMessage> Add(CreateTaskRequest r, ServerCallContext context)
        {
            var res = new TaskResDtoMessage() { Status = 200 };
            try
            {

                //var req= _mapper.Map<CreateTask>( r);

                var req = new CreateTask(
             r.Code,
             r.Description,
             r.ArabicDescription,
             r.AssignedTo,
             r.DeliveryDate?.ToDateTime(),
             r.TaskPriorityId.String_To_guid_OrNull(),
             r.ActivityId.String_To_guid_OrNull(),
             r.AttachedFile,
             r.AttachedFileName,
             Status: EmptyToNull(r.Status),
             LeadId: r.LeadId.String_To_guid_OrNull(),
             ContactId: r.ContactId.String_To_guid_OrNull(),
             AccountId: r.AccountId.String_To_guid_OrNull(),
             OpportunityId: r.OpportunityId.String_To_guid_OrNull(),
             CallDisposition: EmptyToNull(r.CallDisposition),
             CaseId: r.CaseId.String_To_guid_OrNull(),
             ParentTaskId: r.ParentTaskId.String_To_guid_OrNull(),
             ContractId: r.ContractId.String_To_guid_OrNull(),
             ReminderAt: r.ReminderAt?.ToDateTime(),
             ReminderMinutesBefore: r.ReminderMinutesBefore
         ); var created = await _mediator.Send(req);
                // The task as stored, reminder and related records included.
                var item = await _mediator.Send(new GetByIdTask(created.Id));

                TaskResponse activityResponse = _mapper.Map<TaskResponse>(item);
                // `!.Value` used to throw for a task created without a delivery date, so a
                // successful save came back as an error.
                activityResponse.DeliveryDate = item.DeliveryDate?.ToProtobufTimestampForceUtc();
                res.Data = activityResponse;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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
                var req = new DeleteTask(Id);
                var item = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<TaskListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new TaskListResDtoMessage() { Status = 200 };
            try
            {
                var item = await _mediator.Send(new GetAllTask(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                item.Items.ForEach(item =>
                {
                    // var pr = new TaskResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,

                    //   ArabicDescription=item.ArabicDescription, 
                    //   Code = item.Code  
                    // };
                    var pr = _mapper.Map<TaskResponse>(item);
                    if (item.DeliveryDate is not null)
                    {

                        pr.DeliveryDate = item.DeliveryDate.Value.ToProtobufTimestampForceUtc();
                    }
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<TaskResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new TaskResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdTask(Id);
                var item = await _mediator.Send(req);
                TaskResponse activityResponse = _mapper.Map<TaskResponse>(item);
                // A task need not have a date; reading one without failed the whole record.
                activityResponse.DeliveryDate = item.DeliveryDate?.ToProtobufTimestampForceUtc();
                activityResponse.CompletedDateTime = item.CompletedDateTime?.ToProtobufTimestampForceUtc();
                res.Data = activityResponse;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async Task<TaskPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new TaskPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageTasks(null, r.Search) { grpcReq = r };
                var item = await _mediator.Send(request);
                res.Data = new() { PageInfo = item.PageInfo };

                item.Items.ForEach(item =>
                {
                    // var pr = new TaskResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,

                    //     ArabicDescription = item.ArabicDescription,
                    //     Code = item.Code
                    // };
                    var pr = _mapper.Map<TaskResponse>(item);
                    if (item.DeliveryDate is not null)
                    {

                        pr.DeliveryDate = item.DeliveryDate.Value.ToProtobufTimestampForceUtc();
                    }
                    res.Data.Items.Add(pr);
                });


            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var item = await _mediator.Send(new GetAllTask(Ids: null, search: r.Search) { grpcReq = r });
                CommonLookupListResDto commonLookupListResDto = new();
                res.Data = commonLookupListResDto;
                item.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupitem = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description
                    };
                    res.Data.Items.Add(lookupitem);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var item = await _mediator.Send(new GetAllTask(Ids: ids, search: "") { grpcReq = null });
                if (item != null) { }
                res.Data = new();
                item.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupitem = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description
                    };
                    res.Data.Items.Add(lookupitem);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var req = new GetByIdTask(Id);
                var item = await _mediator.Send(req);

                res.Data = new CommonLookupResDto()
                {
                    Id = item.Id.ToString(),
                    Text = item.Description,
                };

            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var request = new GetPageTasks(null, r.Search) { grpcReq = r };
                var item = await _mediator.Send(request);
                res.Data = new() { PageInfo = item.PageInfo };
                item?.Items.ForEach(item =>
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async Task<TaskResDtoMessage> Update(UpdateTaskRequest r, ServerCallContext context)
        {
            var res = new TaskResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                var req = new UpdateTask(Id,
                        r.Code,
                        r.Description,
                        r.ArabicDescription,
                        r.AssignedTo,
                        r.DeliveryDate?.ToDateTime(),
                        r.TaskPriorityId.String_To_guid_OrNull(),
                        r.ActivityId.String_To_guid_OrNull(),
                        r.AttachedFile,
                        r.AttachedFileName,
                        Status: EmptyToNull(r.Status),
                        CallDisposition: EmptyToNull(r.CallDisposition),
                        CompletedDateTime: r.CompletedDateTime?.ToDateTime(),
                        LeadId: r.LeadId.String_To_guid_OrNull(),
                        ContactId: r.ContactId.String_To_guid_OrNull(),
                        AccountId: r.AccountId.String_To_guid_OrNull(),
                        OpportunityId: r.OpportunityId.String_To_guid_OrNull(),
                        CaseId: r.CaseId.String_To_guid_OrNull(),
                        ParentTaskId: r.ParentTaskId.String_To_guid_OrNull(),
                        ContractId: Guid.TryParse(r.ContractId, out var contractId) ? contractId : null,
                        ReminderAt: r.ReminderAt?.ToDateTime(),
                        ReminderMinutesBefore: r.ReminderMinutesBefore
                    );


                //var req = _mapper.Map<UpdateTask>(r);
                await _mediator.Send(req);
                // The whole record as now stored, names included, so the page that saved it shows
                // what the server kept (it answered with only the request's fields).
                var item = await _mediator.Send(new GetByIdTask(Id));
                TaskResponse activityResponse = _mapper.Map<TaskResponse>(item);
                activityResponse.DeliveryDate = item.DeliveryDate?.ToProtobufTimestampForceUtc();
                activityResponse.CompletedDateTime = item.CompletedDateTime?.ToProtobufTimestampForceUtc();
                res.Data = activityResponse;


            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LogACallResDtoMessage> LogACall(LogACallRequest request, ServerCallContext context)
        {
            var res = new LogACallResDtoMessage { Status = 200 };
            try
            {
                var command = new LogACall(
                    request.Description,
                    request.CallDisposition,
                    request.LeadId.String_To_guid_OrNull(),
                    request.ContactId.String_To_guid_OrNull(),
                    request.AccountId.String_To_guid_OrNull(),
                    request.OpportunityId.String_To_guid_OrNull()
                );
                var result = await _mediator.Send(command);
                res.Data = new LogACallResponse
                {
                    Id = result.Id.ToString(),
                    Description = result.Description,
                    CallDisposition = result.CallDisposition,
                    Status = result.Status,
                    CompletedDateTime = result.CompletedDateTime?.ToProtobufTimestampForceUtc(),
                    LeadId = result.LeadId?.ToString(),
                    ContactId = result.ContactId?.ToString(),
                    AccountId = result.AccountId?.ToString(),
                    OpportunityId = result.OpportunityId?.ToString()
                };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(LogACall), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr)?.ToList().ForEach(f =>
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

        public override async Task<CalendarResDtoMessage> GetCalendar(GetCalendarRequest request, ServerCallContext context)
        {
            var res = new CalendarResDtoMessage { Status = 200, Data = new CalendarResultDto() };
            try
            {
                var query = new GetCalendar(
                    request.StartDate.ToDateTime(),
                    request.EndDate.ToDateTime(),
                    EmptyToNull(request.OwnerId),
                    EmptyToNull(request.Scope)
                );
                var result = await _mediator.Send(query);
                result.Events.ForEach(e =>
                {
                    res.Data.Events.Add(new CalendarEventItemDto
                    {
                        Id = e.Id.ToString(),
                        Subject = e.Subject,
                        StartDateTime = e.StartDateTime?.ToProtobufTimestampForceUtc(),
                        EndDateTime = e.EndDateTime?.ToProtobufTimestampForceUtc(),
                        AllDay = e.AllDay,
                        ItemType = e.ItemType,
                        OwnerId = e.OwnerId,
                        Description = e.Description,
                        MeetingUrl = e.MeetingUrl,
                        AccountId = e.AccountId?.ToString(),
                        OpportunityId = e.OpportunityId?.ToString(),
                        ContactId = e.ContactId?.ToString()
                    });
                });
                result.Tasks.ForEach(t =>
                {
                    res.Data.Tasks.Add(new CalendarTaskItemDto
                    {
                        Id = t.Id.ToString(),
                        Description = t.Description,
                        DueDate = t.DueDate?.ToProtobufTimestampForceUtc(),
                        Status = t.Status,
                        AssignedTo = t.AssignedTo,
                        ItemType = t.ItemType,
                        OwnerId = t.OwnerId,
                        CallDisposition = t.CallDisposition,
                        CompletedDateTime = t.CompletedDateTime?.ToProtobufTimestampForceUtc(),
                        LeadId = t.LeadId?.ToString(),
                        ContactId = t.ContactId?.ToString(),
                        AccountId = t.AccountId?.ToString(),
                        OpportunityId = t.OpportunityId?.ToString()
                    });
                });
                res.Data.TeamUserIds.AddRange(result.TeamUserIds ?? new List<string>());
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(GetCalendar), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr)?.ToList().ForEach(f =>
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

        private static TimelineTaskItemDto TimelineTaskItem(TimelineTaskItem t) => new()
        {
            Id = t.Id.ToString(),
            Description = t.Description,
            Status = t.Status,
            DueDate = t.DueDate?.ToProtobufTimestampForceUtc(),
            CompletedDateTime = t.CompletedDateTime?.ToProtobufTimestampForceUtc(),
            CallDisposition = t.CallDisposition,
            ItemType = t.ItemType,
            ParentTaskId = t.ParentTaskId?.ToString(),
            AssignedTo = t.AssignedTo,
            CreatedBy = t.CreatedBy,
        };

        private static TimelineEventItemDto TimelineEventItem(TimelineEventItem e) => new()
        {
            Id = e.Id.ToString(),
            Subject = e.Subject,
            StartDateTime = e.StartDateTime?.ToProtobufTimestampForceUtc(),
            EndDateTime = e.EndDateTime?.ToProtobufTimestampForceUtc(),
            ItemType = e.ItemType,
            ParentTaskId = e.ParentTaskId?.ToString(),
            CreatedBy = e.CreatedBy,
            Agenda = e.Agenda,
        };

        private static TimelineEmailItemDto TimelineEmailItem(TimelineEmailItem em) => new()
        {
            Id = em.Id.ToString(),
            Subject = em.Subject,
            ToAddress = em.ToAddress,
            SentDateTime = em.SentDateTime?.ToProtobufTimestampForceUtc(),
            ItemType = em.ItemType,
            ParentTaskId = em.ParentTaskId?.ToString(),
            CreatedBy = em.CreatedBy,
        };

        // The activities list: the user's meetings and events and every task and call, one page at a time.
        public override async Task<ActivityListPageResDtoMessage> GetActivityPage(App.Grpc.Protobuf.Common.v1.DTO.CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new ActivityListPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Task.Features.GettingActivityPage.V1.GetActivityPage(request));
                res.Data = new ActivityListPageResDto { PageInfo = page.PageInfo };
                foreach (var r in page.Items)
                {
                    res.Data.Items.Add(new ActivityListPageItemDto
                    {
                        Id = r.Id.ToString(),
                        Kind = r.Kind,
                        Subject = r.Subject,
                        ActivityType = r.ActivityType,
                        ActivityTypeId = r.ActivityTypeId?.ToString(),
                        AccountId = r.AccountId?.ToString(),
                        AccountName = r.AccountName,
                        DueDate = r.DueDate.HasValue ? r.DueDate.Value.ToProtobufTimestampForceUtc() : null,
                        Status = r.Status,
                        Priority = r.Priority,
                        AssignedTo = r.AssignedTo,
                        CreatedBy = r.CreatedBy,
                        CreatedAt = r.CreatedAt.ToProtobufTimestampForceUtc(),
                        Description = r.Description,
                        Completed = r.Completed,
                    });
                }
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcTaskServer), nameof(GetActivityPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<ActivityTimelineResDtoMessage> GetActivityTimeline(GetActivityTimelineRequest request, ServerCallContext context)
        {
            var res = new ActivityTimelineResDtoMessage { Status = 200, Data = new ActivityTimelineResultDto() };
            try
            {
                var query = new GetActivityTimeline(
                    request.LeadId.String_To_guid_OrNull(),
                    request.ContactId.String_To_guid_OrNull(),
                    request.AccountId.String_To_guid_OrNull(),
                    request.OpportunityId.String_To_guid_OrNull(),
                    request.CaseId.String_To_guid_OrNull()
                );
                var result = await _mediator.Send(query);
                result.UpcomingTasks.ForEach(x => res.Data.UpcomingTasks.Add(TimelineTaskItem(x)));
                result.UpcomingEvents.ForEach(x => res.Data.UpcomingEvents.Add(TimelineEventItem(x)));
                result.HistoryTasksAndCalls.ForEach(x => res.Data.HistoryTasksAndCalls.Add(TimelineTaskItem(x)));
                result.HistoryEvents.ForEach(x => res.Data.HistoryEvents.Add(TimelineEventItem(x)));
                result.HistoryEmails.ForEach(x => res.Data.HistoryEmails.Add(TimelineEmailItem(x)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcTaskServer), nameof(GetActivityTimeline), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr)?.ToList().ForEach(f =>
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
