using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using Google.Protobuf.WellKnownTypes;
using App.Grpc.Protobuf.Common.v1.DTO;
using App.Grpc.Protobuf.CRM.Case.v1;
using App.Grpc.Protobuf.CRM.Case.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.Case.Features.CreatingCase.V1;
using CRM.Case.Features.DeletingCase.V1;
using CRM.Case.Features.GettingAllCase.V1;
using CRM.Case.Features.GettingByIdCase.V1;
using CRM.Case.Features.UpdatingCase.V1;
using CRM.CaseEscalation.Features.CheckingCaseSla.V1;
using CRM.CaseEscalation.Features.CreatingCaseEscalation.V1;
using CRM.CaseEscalation.Features.GettingAllCaseEscalation.V1;

namespace CRM.GrpcServices.Case.V1
{
    public class GrpcCaseServer : CRMCases.CRMCasesBase
    {
        private readonly ILogger<GrpcCaseServer> _logger;
        private readonly IMediator _mediator;

        public GrpcCaseServer(ILogger<GrpcCaseServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<CaseResDtoMessage> GetById(CommonActionByIdReqDto request, ServerCallContext context)
        {
            var res = new CaseResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var result = await _mediator.Send(new GetByIdCase(id));
                res.Data = MapToResponse(result);
            }
            catch (Exception ex)
            {
                HandleException(ex, res, nameof(GetById), context);
            }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<CasePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new CasePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Case.Features.GettingPageCase.V1.GetPageCases(request));
                res.Data = new CasePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcCaseServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<CaseListResDtoMessage> GetAll(CommonGetAllReqDto request, ServerCallContext context)
        {
            var res = new CaseListResDtoMessage { Status = 200, Data = new CaseListResDto() };
            try
            {
                var items = await _mediator.Send(new GetAllCase(null, null, null));
                items.ForEach(item => res.Data.Items.Add(MapToResponse(item)));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseServer), nameof(GetAll), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<CaseResDtoMessage> Add(CreateCaseRequest request, ServerCallContext context)
        {
            var res = new CaseResDtoMessage { Status = 200 };
            try
            {
                var command = new CreateCase(
                    request.Subject,
                    request.Description,
                    request.Priority,
                    request.Status,
                    request.Origin,
                    request.AccountId.String_To_guid_OrNull(),
                    request.ContactId.String_To_guid_OrNull(),
                    request.OwnerId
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

        public override async Task<CaseResDtoMessage> Update(UpdateCaseRequest request, ServerCallContext context)
        {
            var res = new CaseResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.Id, out var id))
                    throw new ValidationException("Id is invalid format");

                var command = new UpdateCase(
                    id,
                    request.Subject,
                    request.Description,
                    request.Priority,
                    request.Status,
                    request.Origin,
                    request.OwnerId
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

                await _mediator.Send(new DeleteCase(id));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseServer), nameof(Delete), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<CheckCaseSlaResDtoMessage> CheckCaseSla(Empty request, ServerCallContext context)
        {
            var res = new CheckCaseSlaResDtoMessage { Status = 200 };
            try
            {
                var count = await _mediator.Send(new CheckCaseSla());
                res.Data = new CheckCaseSlaResponse { EscalatedCount = count };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseServer), nameof(CheckCaseSla), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<CaseEscalationResDtoMessage> AddCaseEscalation(CreateCaseEscalationRequest request, ServerCallContext context)
        {
            var res = new CaseEscalationResDtoMessage { Status = 200 };
            try
            {
                if (!Guid.TryParse(request.CaseId, out var caseId))
                    throw new ValidationException("CaseId is invalid format");

                var command = new CreateCaseEscalation(caseId, request.EscalatedFrom, request.EscalatedTo, request.Reason);
                var result = await _mediator.Send(command);
                res.Data = new CaseEscalationResponse
                {
                    Id = result.Id.ToString(),
                    CaseId = result.CaseId.ToString(),
                    EscalatedFrom = result.EscalatedFrom,
                    EscalatedTo = result.EscalatedTo,
                    Reason = result.Reason,
                    EscalatedAt = result.EscalatedAt.ToProtobufTimestampForceUtc()
                };
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseServer), nameof(AddCaseEscalation), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        public override async Task<CaseEscalationListResDtoMessage> GetCaseEscalations(GetCaseEscalationsRequest request, ServerCallContext context)
        {
            var res = new CaseEscalationListResDtoMessage { Status = 200, Data = new CaseEscalationListResDto() };
            try
            {
                if (!Guid.TryParse(request.CaseId, out var caseId))
                    throw new ValidationException("CaseId is invalid format");

                var items = await _mediator.Send(new GetAllCaseEscalation(caseId));
                items.ForEach(result => res.Data.Items.Add(new CaseEscalationResponse
                {
                    Id = result.Id.ToString(),
                    CaseId = result.CaseId.ToString(),
                    EscalatedFrom = result.EscalatedFrom,
                    EscalatedTo = result.EscalatedTo,
                    Reason = result.Reason,
                    EscalatedAt = result.EscalatedAt.ToProtobufTimestampForceUtc()
                }));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseServer), nameof(GetCaseEscalations), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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

        private static CaseResponse MapToResponse(CRM.Case.CaseResult r)
        {
            return new CaseResponse
            {
                Id = r.Id.ToString(),
                Subject = r.Subject,
                Description = r.Description,
                Priority = r.Priority,
                Status = r.Status,
                Origin = r.Origin,
                AccountId = r.AccountId?.ToString(),
                ContactId = r.ContactId?.ToString(),
                OwnerId = r.OwnerId,
                AccountCode = r.Account?.Code,
                // The account's name (its Description on accounts saved before Name existed).
                AccountDescription = FirstText(r.Account?.Name, r.Account?.Description),
                // A contact saved with a full name only has no first or last name: its full name stands in.
                ContactFirstName = string.IsNullOrWhiteSpace(r.Contact?.FirstName) && string.IsNullOrWhiteSpace(r.Contact?.LastName)
                    ? r.Contact?.FullName
                    : r.Contact?.FirstName,
                ContactLastName = r.Contact?.LastName,
                CreatedAt = r.CreatedAt?.ToProtobufTimestampForceUtc(),
                SlaDueDate = r.SlaDueDate?.ToProtobufTimestampForceUtc(),
                IsEscalated = r.IsEscalated
            };
        }

        private static string? FirstText(params string?[] values) => values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));

        private void HandleException(Exception ex, CaseResDtoMessage res, string action, ServerCallContext context)
        {
            var details = ex.GetExceptionDetails();
            _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcCaseServer), action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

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
