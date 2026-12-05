using Grpc.Core;
using MediatR;
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.Leads.Features.CreatingLead.V1;

using App.Grpc.Protobuf.CRM.Lead.v1.DTO;
using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Exceptions;
using BuildingBlocks;

using CRM.Contacts.Features.DeletingContact.V1;
using CRM.Leads.Features.GettingAllLead.V1;
using CRM.Leads.Features.GettingByIdLead.V1;
using CRM.Leads.Features.UpdatingLead.V1;
using Mapster;
using App.Grpc.Protobuf.CRM.Lead.v1;

using CRM.Leads.Features.GettingPageLead.V1;
using CRM.Leads.Features.GettingAllByIdLead.V1;
using CRM.Leads.Features.DeleteingLead.V1;
using App.Grpc.Protobuf.CRM.Mail.v1.DTO;
using BuildingBlocks.UtilsExtensions;

using App.Grpc.Protobuf.CRM.Opportunity.v1.DTO;
using CRM.Leads.Features.ConvertToOpportunity.V1;
using CRM.Leads.Features.LeadChangeStatus.V1;
using Google.Protobuf;

namespace CRM.GrpcServices.V1
{
    

    public class GrpcLeadServer: CRMLeads.CRMLeadsBase
    {
        private readonly ILogger<GrpcLeadServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcLeadServer(ILogger<GrpcLeadServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async Task<LeadListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new LeadListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllLead(Ids:null, search:"") );
                res.Data = new();
                result.Items.ForEach(item =>
                {
                  

                    var pr = _mapper.Map<LeadResponse>(item);

                    pr.ExpectedCloseDate = item.ExpectedCloseDate?.ToProtobufTimestampForceUtc();

                    res.Data.Items.Add(pr);


                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LeadResDtoMessage> Add(CreateLeadRequest r, ServerCallContext context)
        {
            var res = new LeadResDtoMessage() { Status = 200 };
            try
            {
                var req = new CreateLead(
              FirstName: r.FirstName,
              LastName: r.LastName,
              Company: r.Company,
              Salutation: r.Salutation,
              Title: r.Title,
              Website: r.Website,
              Code: r.Code,
              Description: r.Description,
              ArabicDescription: r.ArabicDescription,
              // CreateLead.Amount is decimal? and the field is optional. Parsing r.Amount.ToString()
              // turned an unset amount into "" and threw FormatException, so a lead with no amount
              // could not be created at all; carry the value through as the nullable it is.
              Amount: (decimal?)r.Amount,
              // The lead's own date (optional): it used to be "now" whatever was entered.
              ExpectedCloseDate: r.ExpectedCloseDate?.ToDateTime(),
              Note: r.Note,
              Phone: r.Phone,
              Email: r.Email,
                Street: r.Street,
            City: r.City,
            StateProvince: r.StateProvince,
            Country: r.Country,
            ZipPostalCode: r.ZipPostalCode,
            Industry: r.Industry,
            NumberOfEmployees: r.NumberOfEmployees,
AnnualRevenue: (decimal?)r.AnnualRevenue,
EmailOptOut: r.EmailOptOut,
            // All three are Guid? on CreateLead and optional FKs on the table. Update already
            // normalises empty to null further down this file; Add did not, so creating a lead
            // without a source, account or type sent Guid.Empty into the FK and the insert failed.
            LeadSourceId: r.LeadSourceId.String_To_guid_OrNull(),
            CurrencyId: r.CurrencyId,
            AccountId: r.AccountId.String_To_guid_OrNull(),
            LeadTypeId: r.LeadTypeId.String_To_guid_OrNull(),
            AssignTo: r.AssignTo,
            PrimaryCampaignId: r.PrimaryCampaignId.String_To_guid_OrNull() is { } campaign && campaign != Guid.Empty ? campaign : null
                    );
                var result = await _mediator.Send(req);
                LeadResponse activityResponse = _mapper.Map<LeadResponse>(result);
                // `.Value` on a null ExpectedCloseDate threw AFTER the lead had already been saved,
                // so the handler fell into the catch below and never set res.Data: the row existed
                // but the caller got a response with no id back, and the client could not go on to
                // set its status (or link anything to it). Guard it like the other nullable dates.
                if (result.ExpectedCloseDate.HasValue)
                    activityResponse.ExpectedCloseDate = result.ExpectedCloseDate.Value.ToUniversalTime().ToProtobufTimestampForceUtc();
                res.Data = activityResponse;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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
                var req = new DeleteLead(Id);
                var result = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LeadListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new LeadListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllLead(Ids:r.Ids.ToList(), search:""));
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    
                    var pr = _mapper.Map<LeadResponse>(item);
                  
                        pr.ExpectedCloseDate = item.ExpectedCloseDate?.ToProtobufTimestampForceUtc();
                    
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<LeadResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new LeadResDtoMessage() { Status = 200 };
            try
            {
                // List<string> listIds = ["ids","ids"] //System.Guid.Parse(r.Id);
                List<string> listIds = new List<string> { r.Id.ToString() };


                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetAllByIdLead(Id);


                var result = await _mediator.Send(req);
                var pr = _mapper.Map<LeadResponse>(result);

                pr.ExpectedCloseDate = result.ExpectedCloseDate?.ToProtobufTimestampForceUtc();

                res.Data=pr;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async Task<LeadPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new LeadPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageLead(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    // var pr = new ContactResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,

                    //     ArabicDescription = item.ArabicDescription,
                    //     Code = item.Code
                    // };
                    var pr = _mapper.Map<LeadResponse>(item);

                    pr.ExpectedCloseDate = item.ExpectedCloseDate?.ToProtobufTimestampForceUtc();


                    res.Data.Items.Add(pr);
                });


            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllLead(Ids:null, search:""));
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllLead(Ids: ids, search: "") );
                if (result != null) { }
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.ArabicDescription.ToString()
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var request = new GetPageLead(null, r.Search) { grpcReq = r };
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async Task<LeadResDtoMessage> Update(UpdateLeadRequest r, ServerCallContext context)
        {
            var res = new LeadResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }
                // String_To_guid returns Guid.Empty (not null) for an empty/missing value (see
                // Constants). Saving Guid.Empty into an optional FK column violates the foreign key,
                // which is the DbUpdateException / HTTP 500 seen when editing or converting a lead
                // whose payload omits these ids. Normalize empty -> null so the FK stays unset.
                var leadSourceId = r.LeadSourceId.String_To_guid();
                var leadAccountId = r.AccountId.String_To_guid();
                var leadTypeId = r.LeadTypeId.String_To_guid();
                var req = new UpdateLead(
    Id: Guid.Parse(r.Id),
    FirstName: r.FirstName,
    LastName: r.LastName,
    Company: r.Company,
    Salutation: r.Salutation,
    Title: r.Title,
    Website: r.Website,
    Code: r.Code,
    Description: r.Description,
    ArabicDescription: r.ArabicDescription,
    // Same as Add: the amount is optional, and parsing "" off an unset one threw FormatException
    // so the edit could not be saved at all.
    Amount: (decimal?)r.Amount,
    // Unset keeps the stored date (UpdateLeadHandler); it used to be "now" on every edit.
    ExpectedCloseDate: r.ExpectedCloseDate?.ToDateTime(),
    Note: r.Note,
    Phone: r.Phone,
    Email: r.Email,
    Street: r.Street,
    City: r.City,
    StateProvince: r.StateProvince,
    Country: r.Country,
    ZipPostalCode: r.ZipPostalCode,
    Industry: r.Industry,
NumberOfEmployees: r.NumberOfEmployees, 
AnnualRevenue: r.AnnualRevenue != null ? (decimal?)r.AnnualRevenue.Value : null,
    EmailOptOut: r.EmailOptOut,
    LeadSourceId: leadSourceId == Guid.Empty ? (Guid?)null : leadSourceId,
    CurrencyId: r.CurrencyId,
    AccountId: leadAccountId == Guid.Empty ? (Guid?)null : leadAccountId,
    LeadTypeId: leadTypeId == Guid.Empty ? (Guid?)null : leadTypeId,
    AssignTo: r.AssignTo,
    // "" keeps the Primary Campaign Source; the empty Guid removes it (as a campaign's parent).
    PrimaryCampaignId: r.PrimaryCampaignId.String_To_guid_OrNull() is { } campaign && campaign != Guid.Empty ? campaign : null,
    ClearPrimaryCampaign: Guid.TryParse(r.PrimaryCampaignId, out var askedCampaign) && askedCampaign == Guid.Empty,
    // The text fields the user emptied (a blank alone means "not sent").
    ClearedFields: r.ClearedFields.ToList()
);
                //var req = _mapper.Map<UpdateContact>(r);
                var result = await _mediator.Send(req);


                LeadResponse LeadsResponse = _mapper.Map<LeadResponse>(result);
                LeadsResponse.ExpectedCloseDate = result.ExpectedCloseDate?.ToUniversalTime().ToProtobufTimestampForceUtc();

                res.Data = LeadsResponse;
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                // Surface the innermost reason (FK / NOT NULL / length) which GetExceptionDetails drops.
                var rootCause = ex.GetBaseException().Message;
                _logger.LogError(ex, "CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} RootCause:{RootCause} Exception:{Exception}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), rootCause, ex.ToString());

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
                    if (!res.Errors.ContainsKey("rootCause"))
                        res.Errors.Add("rootCause", rootCause);
                }
                else
                    res.Errors.Add("ex", ex.Message);

            }
            return res;
        }

        public override async Task<LeadResDtoMessage> ConvLeadToOpport(ConvertDtToOpportunity r, ServerCallContext context)
        {
            var res = new LeadResDtoMessage() { Status = 200 };
            try
            {
                if (r.Id.GetType() != typeof(string))
                {
                    throw new ValidationException("Id is not of type Guid");
                }
                var req = new LeadIntoOpportunity(
                Id: Guid.Parse(r.Id),
                AddContact: r.AddContact,
                FullName: r.FullName,
                Email: r.Email,
                Phone: r.Phone,
                phoneExtension: r.PhoneExtension,
                fax: r.Fax,
                mobile: r.Mobile,
                position: r.Position,
                SkipOpportunity: r.SkipOpportunity,
                AccountId: Guid.TryParse(r.AccountId, out var accountId) && accountId != Guid.Empty ? accountId : null,
                ContactId: Guid.TryParse(r.ContactId, out var contactId) && contactId != Guid.Empty ? contactId : null,
                OpportunityId: Guid.TryParse(r.OpportunityId, out var opportunityId) && opportunityId != Guid.Empty ? opportunityId : null
                    );
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<LeadResponse>(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                // The actionable reason for a DbUpdateException (FK / NOT NULL / length) lives
                // in the inner SqlException, which GetExceptionDetails swallows. GetBaseException()
                // reaches the innermost exception so staging tests are diagnosable, and we log the
                // full chain (ex.ToString()) instead of just the stack trace.
                var rootCause = ex.GetBaseException().Message;
                _logger.LogError(ex, "CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} RootCause:{RootCause} Exception:{Exception}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(ConvLeadToOpport), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), rootCause, ex.ToString());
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
                    // Always expose the innermost DB/SQL reason so the exact failing column/FK is visible.
                    if (!res.Errors.ContainsKey("rootCause"))
                        res.Errors.Add("rootCause", rootCause);
                }
                else
                    res.Errors.Add("ex", ex.Message);
            }
            return res;
        }
        public override async Task<LeadResDtoMessage> ChangeLeadState(ChangeDtState r, ServerCallContext context)
        {
            var res = new LeadResDtoMessage() { Status = 200 };
            try
            {
                if (r.Id.GetType() != typeof(string) && r.LeadStateId.GetType() != typeof(string))
                {
                    throw new ValidationException("Id is not of type Guid");
                }
                var req = new ChangeLeadStatus(
                Id: Guid.Parse(r.Id),
                LeadStateId: Guid.Parse(r.LeadStateId)
                    );
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<LeadResponse>(result);
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcLeadServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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
