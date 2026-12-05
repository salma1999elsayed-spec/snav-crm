using Grpc.Core;
using MediatR; 
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.Opportunity.Features.CreatingOpportunity.V1;
 
using App.Grpc.Protobuf.CRM.Opportunity.v1.DTO;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Exceptions;
using BuildingBlocks;
using CRM.Opportunity.Features.GettingAllOpportunity.V1;
using CRM.Opportunitys.Features.DeletingOpportunity.V1;
using CRM.Opportunity.Features.GettingByIdOpportunity.V1;
using CRM.Opportunity.Features.GettingPageOpportunitys.V1;
using CRM.Opportunity.Features.UpdatingOpportunity.V1;
using App.Grpc.Protobuf.CRM.Opportunity.v1;
using BuildingBlocks.UtilsExtensions;
using CRM.Opportunity.Features.UpdatingStateOpportunity.V1;

namespace CRM.GrpcServices2.V1
{
  
 

    public class GrpcOpportunityServer : CRMOpportunitys.CRMOpportunitysBase
    {
        private readonly ILogger<GrpcOpportunityServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcOpportunityServer(ILogger<GrpcOpportunityServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async    Task<OpportunityListResDtoMessage>     GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new OpportunityListResDtoMessage() { Status = 200 };
            try
            {
                var item = await _mediator.Send(new GetAllOpportunity(Ids: null, search: "") { grpcReq = r });
                res.Data = new();
                item.Items.ForEach(item =>
                {
                    var pr = new OpportunityResponse()
                    {
             
                    };
                    pr = _mapper.Map<OpportunityResponse>(item);

                    if (item.ExpectedCloseDate is not null)
                    {

                        pr.ExpectedCloseDate = item.ExpectedCloseDate.Value.ToProtobufTimestampForceUtc();
                    }
                    if (item.ClosedDate is not null)
                    {

                        pr.ClosedDate = item.ClosedDate.Value.ToProtobufTimestampForceUtc();
                    }
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async    Task<OpportunityResDtoMessage> Add(CreateOpportunityRequest r, ServerCallContext context)
        {
            var res = new OpportunityResDtoMessage() { Status = 200 };
            try
            {
                // A Timestamp the caller left out arrives as null, and ToDateTime() on it throws
                // NullReferenceException — which reached the browser as a bare 500 ("Object
                // reference not set to an instance of an object") on every lead conversion, since
                // the conversion sends no closedDate: an opportunity that is only just being
                // created has not closed. Both dates are read through the same guard.
                //
                // Sector and OpportunityType are optional references the conversion does not send,
                // and String_To_guid answers Guid.Empty rather than null for a missing one, which
                // the FK rejects on INSERT. They go through String_To_guid_OrNull. So do AccountId and
                // OpportunityStageId: both are required, but NotEmpty on a Guid? lets Guid.Empty
                // through, so a create without an account or stage reached the INSERT and failed
                // there as a bare 500. As null, the validator refuses it with a message (400).
                var req = new CreateOpportunity(
     Code: r.Code,
     Name: r.Description,
     Description: r.Description,
     ArabicDescription: r.ArabicDescription,
     ExpectedCloseDate: r.ExpectedCloseDate?.ToDateTime(),
     Note: r.Note,
     SectorId: r.SectorId.String_To_guid_OrNull(),
     AssignTo: r.AssignTo,
     CurrencyId: r.CurrencyId,
     AccountId: r.AccountId.String_To_guid_OrNull(),
     OpportunityStageId: r.OpportunityStageId.String_To_guid_OrNull(),
     OpportunityTypeId: r.OpportunityTypeId.String_To_guid_OrNull(),
     ClosedLostCase: r.ClosedLostCase,
     ClosedDate: r.ClosedDate?.ToDateTime(),
     Amount: (decimal?)r.Amount,
     Probability: r.Probability,
     ForecastCategory: null,
     // Lead Source and price book wait for CreateOpportunityRequest.lead_source (25) / price_book_id (26) in gnav-proto;
     // then: LeadSource: EmptyToNull(r.LeadSource), PriceBookId: r.PriceBookId.String_To_guid_OrNull().
     LeadSource: null,
     NextStep: null,
     PrimaryCampaignId: r.PrimaryCampaignId.String_To_guid_OrNull(),
     PrimaryContactId: r.PrimaryContactId.String_To_guid_OrNull(),
     PrimaryContactRole: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.PrimaryContactRole)
 );

                var item = await _mediator.Send(req);

                OpportunityResponse activityResponse = _mapper.Map<OpportunityResponse>(item);
                // Guard the nullable dates: a converted lead creates an Opportunity with no
                // ClosedDate (and possibly no ExpectedCloseDate), and `.Value` on a null threw a
                // NullReferenceException AFTER the row was saved — surfacing as a spurious 500.
                if (item.ClosedDate.HasValue)
                    activityResponse.ClosedDate = item.ClosedDate.Value.ToProtobufTimestampForceUtc();
                if (item.ExpectedCloseDate.HasValue)
                    activityResponse.ExpectedCloseDate = item.ExpectedCloseDate.Value.ToProtobufTimestampForceUtc();
                res.Data = activityResponse;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                // Surface the innermost reason (FK / NOT NULL / length) which GetExceptionDetails drops.
                var rootCause = ex.GetBaseException().Message;
                _logger.LogError(ex, "CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} RootCause:{RootCause} Exception:{Exception}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), rootCause, ex.ToString());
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
                    if (!res.Errors.ContainsKey("rootCause"))
                        res.Errors.Add("rootCause", rootCause);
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
                var req = new DeleteOpportunity(Id);
                var item = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<OpportunityListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new OpportunityListResDtoMessage() { Status = 200 };
            try
            {
                var item = await _mediator.Send(new GetAllOpportunity(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                item.Items.ForEach(item =>
                {
                    var pr = new OpportunityResponse()
                    {
          
                    };
                    pr = _mapper.Map<OpportunityResponse>(item);

                    if (item.ExpectedCloseDate is not null)
                    {

                        pr.ExpectedCloseDate = item.ExpectedCloseDate.Value.ToProtobufTimestampForceUtc();
                    }
                    if (item.ClosedDate is not null)
                    {

                        pr.ClosedDate = item.ClosedDate.Value.ToProtobufTimestampForceUtc();
                    }
                    res.Data.Items.Add(  pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<OpportunityResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new OpportunityResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdOpportunity(Id);
                var item = await _mediator.Send(req);
                OpportunityResponse pr = _mapper.Map<OpportunityResponse>(item);
                // The Contact Roles, read with the deal: the gateway has no OpportunityContactRoles route.
                (item.ContactRoleItems ?? new()).ForEach(role => pr.ContactRoles.Add(new OpportunityContactRoleItem
                {
                    Id = role.Id.ToString(), ContactId = role.ContactId.ToString(), ContactName = role.ContactName,
                    Role = role.Role, IsPrimary = role.IsPrimary,
                }));
                if (item.ExpectedCloseDate is not null)
                {

                    pr.ExpectedCloseDate = item.ExpectedCloseDate.Value.ToProtobufTimestampForceUtc();
                }
                if (item.ClosedDate is not null)
                {

                    pr.ClosedDate = item.ClosedDate.Value.ToProtobufTimestampForceUtc();
                }
                res.Data = pr;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async  Task<OpportunityPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new OpportunityPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageOpportunitys(null, r.Search) { grpcReq = r };
                var item = await _mediator.Send(request);
                res.Data = new() { PageInfo = item.PageInfo };

                item.Items.ForEach(item =>
                {
                 
                    var pr = new OpportunityResponse()
                    {

                    };
                    pr = _mapper.Map<OpportunityResponse>(item);

                    if (item.ExpectedCloseDate is not null)
                    {

                        pr.ExpectedCloseDate = item.ExpectedCloseDate.Value.ToProtobufTimestampForceUtc();
                    }
                    if (item.ClosedDate is not null)
                    {

                        pr.ClosedDate = item.ClosedDate.Value.ToProtobufTimestampForceUtc();
                    }
                    res.Data.Items.Add(pr);
                });

              
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var item = await _mediator.Send(new GetAllOpportunity(Ids: null, search: r.Search) { grpcReq = r });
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var item = await _mediator.Send(new GetAllOpportunity(Ids: ids, search: "") { grpcReq = null });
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var req = new GetByIdOpportunity(Id);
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var request = new GetPageOpportunitys(null, r.Search) { grpcReq = r };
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<OpportunityResDtoMessage> Update(UpdateOpportunityRequest r, ServerCallContext context)
        {
            var res = new OpportunityResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                // Same guard as Add: an unset Timestamp is null, not a zero date.
                var req = new UpdateOpportunity(
            Id: Id,
            Code: r.Code,
            Name: r.Description,
            Description: r.Description,
            ArabicDescription: r.ArabicDescription,
            ExpectedCloseDate: r.ExpectedCloseDate?.ToDateTime(),
            Note: r.Note,
            // Same as Add: an optional reference the caller omits must stay unset, not Guid.Empty.
            SectorId: r.SectorId.String_To_guid_OrNull(),
            AssignTo: r.AssignTo,
            CurrencyId: r.CurrencyId,
            AccountId: r.AccountId.String_To_guid_OrNull(),
            OpportunityStageId: r.OpportunityStageId.String_To_guid_OrNull(),
            OpportunityTypeId: r.OpportunityTypeId.String_To_guid_OrNull(),
            ClosedLostCase: r.ClosedLostCase,
            ClosedDate: r.ClosedDate?.ToDateTime(),
            // Unset in the request keeps what is stored (IgnoreNullValues on the update mapping).
            Amount: (decimal?)r.Amount,
            Probability: r.Probability,
            ForecastCategory: null,
            // Null keeps the stored Lead Source and price book. Read them from UpdateOpportunityRequest.lead_source (23) /
            // price_book_id (24) once gnav-proto has them: EmptyToNull(r.LeadSource), r.PriceBookId.String_To_guid_OrNull().
            LeadSource: null,
            NextStep: null,
            PrimaryCampaignId: r.PrimaryCampaignId.String_To_guid_OrNull()
        );
                var item = await _mediator.Send(req);
                OpportunityResponse pr = _mapper.Map<OpportunityResponse>(item);
                if (item.ExpectedCloseDate is not null)
                {

                    pr.ExpectedCloseDate = item.ExpectedCloseDate.Value.ToProtobufTimestampForceUtc();
                }
                if (item.ClosedDate is not null)
                {

                    pr.ClosedDate = item.ClosedDate.Value.ToProtobufTimestampForceUtc();
                }
                res.Data = pr;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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


        public override async Task<OpportunityResDtoMessage> UpdateState(UpdateStateRequest request, ServerCallContext context)
        {
            var res = new OpportunityResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                if (!Guid.TryParse(request.StateId, out Guid state))
                {
                    throw new ValidationException("State Id is invalid format ");
                }

                var req = new UpdateStateOpportunity(Id,
                                        state
                                        );
                var item = await _mediator.Send(req);
                OpportunityResponse pr = _mapper.Map<OpportunityResponse>(item.result);
                
                res.Data = pr;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override Task<OpportunityResDtoMessage> ChangeOpportunityState(UpdateStateRequest request, ServerCallContext context)
        {
            return UpdateState(request, context);
        }

    }
}
