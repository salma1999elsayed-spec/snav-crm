using Grpc.Core;
using MediatR; 
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.Contact.Features.CreatingContact.V1;
 
using App.Grpc.Protobuf.CRM.Contact.v1.DTO;

namespace CRM.GrpcServices2.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using CRM.Contact.Features.GettingAllContact.V1;
    using CRM.Contact.Features;
    using CRM.Contact.Features.CreatingContact.V1;
    using CRM.Contacts.Features.DeletingContact.V1;
    using CRM.Contact.Features.GettingByIdContact.V1;
    using CRM.Contact.Features.GettingPageContacts.V1;
    using CRM.Contact.Features.UpdatingContact.V1;
    using App.Grpc.Protobuf.CRM.Contact.v1;
 
    using Mapster;
    using System.Globalization;
    using CRM.Leads.Features.GettingPageLead.V1;

    public class GrpcContactServer : CRMContacts.CRMContactsBase
    {
        private readonly ILogger<GrpcContactServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcContactServer(ILogger<GrpcContactServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async    Task<ContactListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ContactListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllContact(Ids: null, search: "") { grpcReq = r });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    var pr = new ContactResponse()
                    {
                  

                    };
                      pr=   _mapper.Map<ContactResponse>(item);
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async    Task<ContactResDtoMessage> Add(CreateContactRequest r, ServerCallContext context)
        {
            var res = new ContactResDtoMessage() { Status = 200 };
            try
            {

                //var req= _mapper.Map<CreateContact>( r);
                // CreateContactRequest carries a single FullName; the validator requires the last
                // name only. Split FullName: the last token is the LastName, the rest the
                // FirstName; a single token is the LastName alone, with no FirstName.
                var fullName = (r.FullName ?? string.Empty).Trim();
                var nameParts = fullName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                var firstName = nameParts.Length > 1 ? string.Join(" ", nameParts[..^1]) : "";
                var lastName = nameParts.Length > 0 ? nameParts[^1] : "";
                var req = new CreateContact(
     Code: r.Code,
     // AccountId is optional (Guid? here, an optional FK on the table) and proto3 gives an
     // unsent string as "". String_To_guid turns that into Guid.Empty, which is a real value as
     // far as the FK is concerned and no Account has it, so saving a contact with no account
     // failed on INSERT with a 500 instead of leaving the column null.
     AccountId: r.AccountId.String_To_guid_OrNull(),
     Title: r.Title,
     Salutation: null,
     FirstName: firstName,
     LastName: lastName,
     Email: r.Email,
     Phone: r.Phone,
     PhoneExtension: r.PhoneExtension,
     Fax: r.Fax,
     Mobile: r.Mobile,
     Position: r.Position,
     ReportsTo: null,
     Description: null,
     MailingStreet: r.MailingStreet,
     MailingCity: r.MailingCity,
     MailingState: r.MailingState,
     MailingZip: r.MailingZip,
     MailingCountry: r.MailingCountry,
     LeadSourceId: null,
     ReportsToId: r.ReportsToId.String_To_guid_OrNull(),
     Owner: r.Owner
 );                //var req = new CreateContact( r.Code, r.Description, r.ArabicDescription, r.Email, r.Phone, r.Fax, r.Url, r.Address, r.CityId, r.Note, r.ContactTypeId, r.SectorId, r.TotalEmployees, ((decimal)r.AnnualRevenue), r.OwnerName, r.BoardChairmanName, r.HrdirectorName, r.SalesDirectorName, r.ChiefExecutiveOfficerName, r.TrainingDirectorName, r.ServiceSupportDirectorName, r.FinancialDirectorName, r.ItdirectorName, r.OperationsDirectorName, r.Environment, r.LocationOnMap );
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ContactResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                // Surface the innermost reason (FK / NOT NULL / length) which GetExceptionDetails drops.
                var rootCause = ex.GetBaseException().Message;
                _logger.LogError(ex, "CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} RootCause:{RootCause} Exception:{Exception}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), rootCause, ex.ToString());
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
                var req = new DeleteContact(Id);
                var result = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<ContactListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new ContactListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllContact(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    // var pr = new ContactResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,
               
                    //   ArabicDescription=item.ArabicDescription, 
                    //   Code = item.Code  
                    // };
                      var pr=   _mapper.Map<ContactResponse>(item);
                    res.Data.Items.Add(  pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<ContactResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new ContactResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new GetByIdContact(Id);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ContactResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async  Task<ContactPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new ContactPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageContacts(null, r.Search) { grpcReq = r };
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
                    var pr=   _mapper.Map<ContactResponse>(item);
                    res.Data.Items.Add(pr);
                });

              
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllContact(Ids: null, search: r.Search) { grpcReq = r });
                CommonLookupListResDto commonLookupListResDto = new();
                res.Data = commonLookupListResDto;
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Title
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllContact(Ids: ids, search: "") { grpcReq = null });
                if (result != null) { }
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Title
                    };
                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var req = new GetByIdContact(Id);
                var result = await _mediator.Send(req);

                res.Data = new CommonLookupResDto()
                {
                    Id = result.Id.ToString(),
                    Text = result.Title,
                };

            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var request = new GetPageContacts(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };
                result?.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupRes = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Title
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



        public override async  Task<ContactResDtoMessage> Update(UpdateContactRequest r, ServerCallContext context)
        {
            var res = new ContactResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }

                // Same as Add: Guid.Empty is not "no account", it is an account id nothing has, so
                // clearing a contact's account used to fail the update with a 500.
                var req = new UpdateContact(Id, r.Code, r.AccountId.String_To_guid_OrNull(), r.Title, r.FullName, r.Email, r.Phone, r.PhoneExtension, r.Fax, r.Mobile, r.Position,
                    r.MailingStreet, r.MailingCity, r.MailingState, r.MailingZip, r.MailingCountry, r.Owner,
                    r.Status, r.StatusReason, r.StatusDetails,
                    // "" keeps Reports To; the empty Guid removes it (as a lead's campaign).
                    ReportsToId: r.ReportsToId.String_To_guid_OrNull(),
                    ClearReportsTo: Guid.TryParse(r.ReportsToId, out var askedManager) && askedManager == Guid.Empty);



                //var req = _mapper.Map<UpdateContact>(r);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<ContactResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContactServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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




        public override async Task<ContactResDtoMessage> SetActive(SetContactActiveRequest r, ServerCallContext context)
        {
            var res = new ContactResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CRM.Contact.Features.SettingContactActive.V1.SetContactActive(
                    CRM.GrpcServices.GrpcErrors.ParseId(r.Id), r.Active, CRM.GrpcServices.GrpcErrors.EmptyToNull(r.Reason), r.LeftCompany,
                    CRM.GrpcServices.GrpcErrors.EmptyToNull(r.Details)));
                res.Data = _mapper.Map<ContactResponse>(result);
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrors.Apply(_logger, nameof(GrpcContactServer), nameof(SetActive), ex, context, res.Errors,
                    s => res.Status = s, t => res.Title = t);
            }
            return res;
        }
    }
}
