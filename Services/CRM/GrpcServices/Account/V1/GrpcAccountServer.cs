using Grpc.Core;
using MediatR; 
using App.Grpc.Protobuf.StarterKits.v1;
using App.Grpc.Protobuf.StarterKits.v1.DTO;
using CRM.Account.Features.CreatingAccount.V1;
 
using App.Grpc.Protobuf.CRM.Account.v1.DTO;

namespace CRM.GrpcServices2.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using BuildingBlocks.Exceptions;
    using BuildingBlocks;
    using CRM.Account.Features.GettingAllAccount.V1;
    using CRM.Account.Features;
    using CRM.Account.Features.CreatingAccount.V1;
    using CRM.Accounts.Features.DeletingAccount.V1;
    using CRM.Account.Features.GettingByIdAccount.V1;
    using CRM.Account.Features.GettingPageAccounts.V1;
    using CRM.Account.Features.UpdatingAccount.V1;
    using App.Grpc.Protobuf.CRM.Account.v1;
 
    using Mapster;
    using System.Globalization;

    public class GrpcAccountServer : CRMAccounts.CRMAccountsBase
    {
        private readonly ILogger<GrpcAccountServer> _logger;
        private readonly IHttpContextAccessor _httpContextAccessor;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        /// <summary>
        /// An optional reference from the request: "" (what proto3 sends for "none") or Guid.Empty
        /// is null, since saving Guid.Empty into an FK column names a row that does not exist.
        /// </summary>
        private static Guid? OptionalGuid(string? value) =>
            Guid.TryParse(value, out var id) && id != Guid.Empty ? id : null;

        public GrpcAccountServer(ILogger<GrpcAccountServer> logger, IHttpContextAccessor httpContextAccessor, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _httpContextAccessor = httpContextAccessor;
            _mediator = mediator;
            _mapper = mapper;
        }

        public override async    Task<AccountListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new AccountListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllAccount(Ids: null, search: "") { grpcReq = r });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    var pr = new AccountResponse()
                    {
                  

                    };
                      pr=   _mapper.Map<AccountResponse>(item);
                    res.Data.Items.Add(pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async    Task<AccountResDtoMessage> Add(CreateAccountRequest r, ServerCallContext context)
        {
            var res = new AccountResDtoMessage() { Status = 200 };
            try
            {

                //var req= _mapper.Map<CreateAccount>( r);
                var req = new CreateAccount(
    Code: r.Code,
    // Path B: Name is now a first-class proto field. Fall back to Description only for older
    // gateways/clients that have not been regenerated yet and still send Name empty, so the
    // NotEmpty validation keeps passing during the transition.
    Name: string.IsNullOrWhiteSpace(r.Name) ? r.Description : r.Name,
    Description: r.Description,
    ArabicDescription: r.ArabicDescription,
    Email: r.Email,
    Phone: r.Phone,
    Fax: r.Fax,
    Url: r.Url,
    Address: r.Address,
    CityId: r.CityId,
    Note: r.Note,
    // Guid.Parse throws FormatException on an empty/absent proto string (its default ""),
    // which surfaced as HTTP 500 during Lead→Account conversion where no type/sector is chosen.
    // TryParse maps a missing value to null, which the nullable command fields accept.
    AccountTypeId: Guid.TryParse(r.AccountTypeId, out var accTypeId) ? accTypeId : (Guid?)null,
    SectorId: Guid.TryParse(r.SectorId, out var sectorId) ? sectorId : (Guid?)null,
    TotalEmployees: r.TotalEmployees,
    AnnualRevenue: (decimal)r.AnnualRevenue,
    OwnerName: r.OwnerName,
    BoardChairmanName: r.BoardChairmanName,
    HrdirectorName: r.HrdirectorName,
    SalesDirectorName: r.SalesDirectorName,
    ChiefExecutiveOfficerName: r.ChiefExecutiveOfficerName,
    TrainingDirectorName: r.TrainingDirectorName,
    ServiceSupportDirectorName: r.ServiceSupportDirectorName,
    FinancialDirectorName: r.FinancialDirectorName,
    ItdirectorName: r.ItdirectorName,
    OperationsDirectorName: r.OperationsDirectorName,
    Environment: r.Environment,
    LocationOnMap: r.LocationOnMap,
    ParentAccountId: OptionalGuid(r.ParentAccountId),
    AccountClassificationId: OptionalGuid(r.AccountClassificationId),
    AccountLifecycleStatusId: OptionalGuid(r.AccountLifecycleStatusId),
    IndustryId: OptionalGuid(r.IndustryId),
    BillingStreet: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingStreet),
    BillingCity: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingCity),
    BillingState: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingState),
    BillingZip: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingZip),
    BillingCountry: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingCountry),
    ShippingStreet: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingStreet),
    ShippingCity: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingCity),
    ShippingState: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingState),
    ShippingZip: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingZip),
    ShippingCountry: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingCountry),
    PrimaryContactId: OptionalGuid(r.PrimaryContactId),
    AllowDuplicate: r.AllowDuplicate
);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<AccountResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(Add), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);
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

        public override async    Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                var req = new DeleteAccount(Id);
                var result = await _mediator.Send(req);

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async  Task<AccountListResDtoMessage> GetAllByIds(CommonActionByIdsReqDto r, ServerCallContext context)
        {

            var res = new AccountListResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new GetAllAccount(Ids: r.Ids.ToList(), search: "") { grpcReq = null });
                res.Data = new();
                result.Items.ForEach(item =>
                {
                    // var pr = new AccountResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,
               
                    //   ArabicDescription=item.ArabicDescription, 
                    //   Code = item.Code  
                    // };
                      var pr=   _mapper.Map<AccountResponse>(item);
                    res.Data.Items.Add(  pr);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(GetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        /// <summary>
        /// The account as its page reads it: its fields, its history and its Updates feed. The gateway
        /// has no RecordHistories or feed route, so both travel with the account.
        /// </summary>
        private async Task<AccountResponse> AccountWithFeedAsync(Guid id)
        {
            var result = await _mediator.Send(new GetByIdAccount(id));
            var data = _mapper.Map<AccountResponse>(result);
            static Google.Protobuf.WellKnownTypes.Timestamp Utc(DateTime value) =>
                Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(value, DateTimeKind.Utc));
            (result.HistoryItems ?? new()).ForEach(h => data.History.Add(new AccountHistoryItem
            {
                Id = h.Id.ToString(), Field = h.Field, OldValue = h.OldValue, NewValue = h.NewValue,
                ChangedBy = h.ChangedBy ?? "", ChangedAt = Utc(h.ChangedAt),
            }));
            (result.UpdateItems ?? new()).ForEach(u =>
            {
                var item = new AccountUpdateItem { Id = u.Id.ToString(), UserId = u.UserId, Content = u.Content, CreatedAt = Utc(u.CreatedAt) };
                item.MentionedUserIds.AddRange(u.MentionedUserIds);
                u.Comments.ForEach(c =>
                {
                    var comment = new AccountUpdateCommentItem
                    {
                        Id = c.Id.ToString(), UpdateId = c.UpdateId.ToString(), UserId = c.UserId, CommentText = c.CommentText, CreatedAt = Utc(c.CreatedAt),
                    };
                    comment.MentionedUserIds.AddRange(c.MentionedUserIds);
                    item.Comments.Add(comment);
                });
                data.Updates.Add(item);
            });
            return data;
        }

        public override async  Task<AccountResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new AccountResDtoMessage() { Status = 200 };
            try
            {

                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format " + r.Id);
                }
                res.Data = await AccountWithFeedAsync(Id);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(GetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
        public override async  Task<AccountPageResDtoMessage> GetPage(CommonGetPageReqDto r, ServerCallContext context)
        {
            var res = new AccountPageResDtoMessage() { Status = 200 };
            try
            {
                var request = new GetPageAccounts(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };

                result.Items.ForEach(item =>
                {
                    // var pr = new AccountResponse()
                    // {
                    //     Id = item.Id.ToString(),
                    //     Description = item.Description,
           
                    //     ArabicDescription = item.ArabicDescription,
                    //     Code = item.Code
                    // };
  var pr=   _mapper.Map<AccountResponse>(item);
                    res.Data.Items.Add(pr);
                });

              
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(GetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllAccount(Ids: null, search: r.Search) { grpcReq = r });
                CommonLookupListResDto commonLookupListResDto = new();
                res.Data = commonLookupListResDto;
                result.Items.ForEach(item =>
                {
                    CommonLookupResDto lookupResult = new CommonLookupResDto()
                    {
                        Id = item.Id.ToString(),
                        Text = item.Description,
                    
                    };
                    lookupResult.Kv.TryAdd(nameof(item.Notice), item.Notice ?? string.Empty);

                    res.Data.Items.Add(lookupResult);
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(LookupGetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var result = await _mediator.Send(new GetAllAccount(Ids: ids, search: "") { grpcReq = null });
                if (result != null) { }
                res.Data = new();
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(LookupGetAllByIds), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var req = new GetByIdAccount(Id);
                var result = await _mediator.Send(req);

                res.Data = new CommonLookupResDto()
                {
                    Id = result.Id.ToString(),
                    Text = result.Description,
                };

            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(LookupGetById), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
                var request = new GetPageAccounts(null, r.Search) { grpcReq = r };
                var result = await _mediator.Send(request);
                res.Data = new() { PageInfo = result.PageInfo };
                result?.Items.ForEach(item =>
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
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(LookupGetPage), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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



        public override async  Task<AccountResDtoMessage> Update(UpdateAccountRequest r, ServerCallContext context)
        {
            var res = new AccountResDtoMessage() { Status = 200 };
            try
            {
                if (!Guid.TryParse(r.Id, out Guid Id))
                {
                    throw new ValidationException("Id is invalid format ");
                }

                // An Account Update (Chatter post) or a comment on one: saved on its own, and nothing
                // else in the request is applied. Answers with the account and its feed.
                if (r.FeedPost is not null)
                {
                    await _mediator.Send(new CRM.AccountFeed.Features.PostingAccountFeed.V1.PostAccountFeed(Id, r.FeedPost.Content,
                        Guid.TryParse(r.FeedPost.UpdateId, out var updateId) ? updateId : null));
                    res.Data = await AccountWithFeedAsync(Id);
                    return res;
                }

                var req = new UpdateAccount(
                    Id: Id,
                    Code: r.Code,
                    // Path B: Name is now a first-class proto field (see CreateAccountRequest).
                    Name: string.IsNullOrWhiteSpace(r.Name) ? r.Description : r.Name,
                    Description: r.Description,
                    ArabicDescription: r.ArabicDescription,
                    Email: r.Email,
                    Phone: r.Phone,
                    Fax: r.Fax,
                    Url: r.Url,
                    Address: r.Address,
                    CityId: r.CityId,
                    Note: r.Note,
                    // TryParse instead of Guid.Parse: an empty type/sector must map to null, not throw 500.
                    AccountTypeId: Guid.TryParse(r.AccountTypeId, out var accTypeId) ? accTypeId : (Guid?)null,
                    SectorId: Guid.TryParse(r.SectorId, out var sectorId) ? sectorId : (Guid?)null,
                    TotalEmployees: r.TotalEmployees,
                    AnnualRevenue: (decimal)r.AnnualRevenue,
                    OwnerName: r.OwnerName,
                    BoardChairmanName: r.BoardChairmanName,
                    HrdirectorName: r.HrdirectorName,
                    SalesDirectorName: r.SalesDirectorName,
                    ChiefExecutiveOfficerName: r.ChiefExecutiveOfficerName,
                    TrainingDirectorName: r.TrainingDirectorName,
                    ServiceSupportDirectorName: r.ServiceSupportDirectorName,
                    FinancialDirectorName: r.FinancialDirectorName,
                    ItdirectorName: r.ItdirectorName,
                    OperationsDirectorName: r.OperationsDirectorName,
                    Environment: r.Environment,
                    LocationOnMap: r.LocationOnMap,
                    ParentAccountId: OptionalGuid(r.ParentAccountId),
                    AccountClassificationId: OptionalGuid(r.AccountClassificationId),
                    AccountLifecycleStatusId: OptionalGuid(r.AccountLifecycleStatusId),
                    IndustryId: OptionalGuid(r.IndustryId),
                    BillingStreet: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingStreet),
                    BillingCity: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingCity),
                    BillingState: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingState),
                    BillingZip: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingZip),
                    BillingCountry: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.BillingCountry),
                    ShippingStreet: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingStreet),
                    ShippingCity: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingCity),
                    ShippingState: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingState),
                    ShippingZip: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingZip),
                    ShippingCountry: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.ShippingCountry),
                    PrimaryContactId: OptionalGuid(r.PrimaryContactId),
                    Status: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.Status),
                    StatusReason: CRM.GrpcServices.GrpcErrors.EmptyToNull(r.StatusReason),
                    ClearedFields: r.ClearedFields.ToList()
                );

                //var req = _mapper.Map<UpdateAccount>(r);
                var result = await _mediator.Send(req);
                res.Data = _mapper.Map<AccountResponse>(result);
            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcAccountServer), nameof(Update), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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




        public override async Task<AccountResDtoMessage> SetActive(SetAccountActiveRequest r, ServerCallContext context)
        {
            var res = new AccountResDtoMessage() { Status = 200 };
            try
            {
                var result = await _mediator.Send(new CRM.Account.Features.SettingAccountActive.V1.SetAccountActive(
                    CRM.GrpcServices.GrpcErrors.ParseId(r.Id), r.Active, CRM.GrpcServices.GrpcErrors.EmptyToNull(r.Reason)));
                res.Data = _mapper.Map<AccountResponse>(result);
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrors.Apply(_logger, nameof(GrpcAccountServer), nameof(SetActive), ex, context, res.Errors,
                    s => res.Status = s, t => res.Title = t);
            }
            return res;
        }
    }
}
