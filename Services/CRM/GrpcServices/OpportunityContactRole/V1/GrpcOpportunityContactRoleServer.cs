using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.OpportunityContactRole.v1;
using App.Grpc.Protobuf.CRM.OpportunityContactRole.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using CRM.OpportunityContactRole.Features.CreatingOpportunityContactRole.V1;
using CRM.OpportunityContactRole.Features.DeletingOpportunityContactRole.V1;
using CRM.OpportunityContactRole.Features.GettingAllOpportunityContactRole.V1;

namespace CRM.GrpcServices.OpportunityContactRole.V1
{
    public class GrpcOpportunityContactRoleServer : CRMOpportunityContactRoles.CRMOpportunityContactRolesBase
    {
        private readonly ILogger<GrpcOpportunityContactRoleServer> _logger;
        private readonly IMediator _mediator;

        public GrpcOpportunityContactRoleServer(ILogger<GrpcOpportunityContactRoleServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<OpportunityContactRoleResDtoMessage> Add(CreateOpportunityContactRoleRequest request, ServerCallContext context)
        {
            var res = new OpportunityContactRoleResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.OpportunityId, out var opportunityId))
                    throw new ValidationException("OpportunityId is invalid format");
                if (!Guid.TryParse(request.ContactId, out var contactId))
                    throw new ValidationException("ContactId is invalid format");

                var command = new CreateOpportunityContactRole(opportunityId, contactId, request.Role, request.IsPrimary);
                var result = await _mediator.Send(command);

                res.Data = new OpportunityContactRoleResponse
                {
                    Id = result.Id.ToString(),
                    OpportunityId = result.OpportunityId.ToString(),
                    ContactId = result.ContactId.ToString(),
                    Role = result.Role,
                    IsPrimary = result.IsPrimary,
                    ContactFirstName = result.Contact?.FirstName,
                    ContactLastName = result.Contact?.LastName
                };
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Add), context);
            }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                await _mediator.Send(new DeleteOpportunityContactRole(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityContactRoleServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors != null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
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

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<OpportunityContactRolePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new OpportunityContactRolePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.OpportunityContactRole.Features.GettingPageOpportunityContactRole.V1.GetPageOpportunityContactRoles(request));
                res.Data = new OpportunityContactRolePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(new OpportunityContactRoleResponse
                {
                    Id = item.Id.ToString(),
                    OpportunityId = item.OpportunityId.ToString(),
                    ContactId = item.ContactId.ToString(),
                    Role = item.Role,
                    IsPrimary = item.IsPrimary,
                    ContactFirstName = item.Contact?.FirstName,
                    ContactLastName = item.Contact?.LastName
                }));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcOpportunityContactRoleServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<OpportunityContactRoleListResDtoMessage> GetAll(GetOpportunityContactRolesRequest request, ServerCallContext context)
        {
            var res = new OpportunityContactRoleListResDtoMessage { Status = 200, Data = new OpportunityContactRoleListResDto() };
            try
            {
                if (!Guid.TryParse(request.OpportunityId, out var opportunityId))
                    throw new ValidationException("OpportunityId is invalid format");

                var items = await _mediator.Send(new GetAllOpportunityContactRole(opportunityId));
                items.ForEach(result =>
                {
                    res.Data.Items.Add(new OpportunityContactRoleResponse
                    {
                        Id = result.Id.ToString(),
                        OpportunityId = result.OpportunityId.ToString(),
                        ContactId = result.ContactId.ToString(),
                        Role = result.Role,
                        IsPrimary = result.IsPrimary,
                        ContactFirstName = result.Contact?.FirstName,
                        ContactLastName = result.Contact?.LastName
                    });
                });
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityContactRoleServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors != null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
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

        private void HandleException(Exception ex, OpportunityContactRoleResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcOpportunityContactRoleServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

            if (details != null)
            {
                res.Status = details.StatusCode;
                res.Title = details.Title;
                if (details.Errors != null)
                {
                    var errorsStr = JsonConvert.SerializeObject(details.Errors);
                    JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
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
    }
}
