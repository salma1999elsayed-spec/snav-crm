using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Contract.v1;
using App.Grpc.Protobuf.CRM.Contract.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Contract.Features.CreatingContract.V1;
using CRM.Contract.Features.DeletingContract.V1;
using CRM.Contract.Features.GettingAllContract.V1;
using CRM.Contract.Features.UpdatingContract.V1;

namespace CRM.GrpcServices.Contract.V1
{
    public class GrpcContractServer : CRMContracts.CRMContractsBase
    {
        private readonly ILogger<GrpcContractServer> _logger;
        private readonly IMediator _mediator;

        public GrpcContractServer(ILogger<GrpcContractServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<ContractPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new ContractPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Contract.Features.GettingPageContract.V1.GetPageContracts(request));
                res.Data = new ContractPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcContractServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<ContractListResDtoMessage> GetAll(GetContractsRequest request, ServerCallContext context)
        {
            var res = new ContractListResDtoMessage { Status = 200, Data = new ContractListResDto() };
            try
            {
                Guid? accId = null;
                if (!string.IsNullOrWhiteSpace(request.AccountId) && Guid.TryParse(request.AccountId, out var parsed))
                    accId = parsed;

                var items = await _mediator.Send(new GetAllContract(accId, request.Status,
                    request.StartDate?.ToDateTime(), request.EndDate?.ToDateTime()));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContractServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<ContractResDtoMessage> Add(CreateContractRequest request, ServerCallContext context)
        {
            var res = new ContractResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.AccountId, out var accId))
                    throw new ValidationException("AccountId is invalid format");

                var command = new CreateContract(
                    request.ContractNumber,
                    accId,
                    request.OpportunityId.String_To_guid_OrNull(),
                    request.StartDate?.ToDateTime(),
                    request.EndDate?.ToDateTime(),
                    request.Status,
                    request.RenewalTerms,
                    request.ContractValue.HasValue ? (decimal)request.ContractValue.Value : null,
                    request.Description
                );
                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Add), context);
            }
            return res;
        }

        public override async Task<ContractResDtoMessage> Update(UpdateContractRequest request, ServerCallContext context)
        {
            var res = new ContractResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateContract(
                    id,
                    request.StartDate?.ToDateTime(),
                    request.EndDate?.ToDateTime(),
                    request.Status,
                    request.RenewalTerms,
                    request.ContractValue.HasValue ? (decimal)request.ContractValue.Value : null,
                    request.Description
                );
                var result = await _mediator.Send(command);
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(Update), context);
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

                await _mediator.Send(new DeleteContract(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContractServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static ContractResponse MapToResponse(CRM.Contract.ContractResult r)
        {
            return new ContractResponse
            {
                Id = r.Id.ToString(),
                ContractNumber = r.ContractNumber,
                AccountId = r.AccountId.ToString(),
                OpportunityId = r.OpportunityId?.ToString(),
                StartDate = r.StartDate?.ToProtobufTimestampForceUtc(),
                EndDate = r.EndDate?.ToProtobufTimestampForceUtc(),
                Status = r.Status,
                RenewalTerms = r.RenewalTerms,
                ContractValue = r.ContractValue.HasValue ? (double)r.ContractValue.Value : null,
                AccountName = r.AccountName,
                Description = r.Description,
                ActivatedDate = r.ActivatedDate?.ToProtobufTimestampForceUtc(),
                CreatedAt = r.CreatedAt?.ToProtobufTimestampForceUtc(),
                CreatedBy = r.CreatedBy,
            };
        }

        private void HandleException(Exception ex, ContractResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcContractServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
