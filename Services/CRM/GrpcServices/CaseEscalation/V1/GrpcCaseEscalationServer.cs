using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.CaseEscalation.V1
{
    using App.Grpc.Protobuf.CRM.CaseEscalation.v1;
    using App.Grpc.Protobuf.CRM.CaseEscalation.v1.DTO;
    using CRM.CaseEscalation;
    using CRM.CaseEscalation.Features.CheckingCaseSla.V1;
    using CRM.CaseEscalation.Features.CreatingCaseEscalation.V1;
    using CRM.CaseEscalation.Features.GettingAllCaseEscalation.V1;

    /// <summary>
    /// A case's escalations: escalate it (the case moves to Escalated), list its history, and run
    /// the SLA check that escalates every open case past its due date.
    /// </summary>
    public class GrpcCaseEscalationServer : CRMCaseEscalations.CRMCaseEscalationsBase
    {
        private readonly ILogger<GrpcCaseEscalationServer> _logger;
        private readonly IMediator _mediator;

        public GrpcCaseEscalationServer(ILogger<GrpcCaseEscalationServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static CaseEscalationResponse ToResponse(CaseEscalationResult x) => new()
        {
            Id = x.Id.ToString(),
            CaseId = x.CaseId.ToString(),
            EscalatedFrom = x.EscalatedFrom,
            EscalatedTo = x.EscalatedTo,
            Reason = x.Reason,
            EscalatedAt = x.EscalatedAt.ToProtobufTimestampForceUtc(),
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcCaseEscalationServer), action, ex, context, errors, setStatus, setTitle);

        public override async Task<CaseEscalationResDtoMessage> Add(CreateCaseEscalationRequest r, ServerCallContext context)
        {
            var res = new CaseEscalationResDtoMessage { Status = 200 };
            try
            {
                res.Data = ToResponse(await _mediator.Send(new CreateCaseEscalation(
                    GrpcErrors.ParseId(r.CaseId), null, GrpcErrors.EmptyToNull(r.EscalatedTo), GrpcErrors.EmptyToNull(r.Reason))));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<CaseEscalationPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new CaseEscalationPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.CaseEscalation.Features.GettingPageCaseEscalation.V1.GetPageCaseEscalations(request));
                res.Data = new CaseEscalationPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(ToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcCaseEscalationServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<CaseEscalationListResDtoMessage> GetAll(GetCaseEscalationsRequest r, ServerCallContext context)
        {
            var res = new CaseEscalationListResDtoMessage { Status = 200, Data = new() };
            try
            {
                var items = await _mediator.Send(new GetAllCaseEscalation(GrpcErrors.ParseId(r.CaseId)));
                items.OrderByDescending(x => x.EscalatedAt).ToList().ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CheckCaseSlaResDtoMessage> CheckSla(CheckCaseSlaRequest r, ServerCallContext context)
        {
            var res = new CheckCaseSlaResDtoMessage { Status = 200 };
            try { res.Escalated = await _mediator.Send(new CheckCaseSla()); }
            catch (Exception ex) { Fail(ex, context, nameof(CheckSla), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
