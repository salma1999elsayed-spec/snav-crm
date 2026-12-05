using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.RecordHistory.V1
{
    using App.Grpc.Protobuf.CRM.RecordHistory.v1;
    using App.Grpc.Protobuf.CRM.RecordHistory.v1.DTO;
    using CRM.RecordHistory.Features.GettingRecordHistory.V1;

    /// <summary>The change history of an opportunity or an account. Read-only: the server writes it.</summary>
    public class GrpcRecordHistoryServer : CRMRecordHistories.CRMRecordHistoriesBase
    {
        private readonly ILogger<GrpcRecordHistoryServer> _logger;
        private readonly IMediator _mediator;

        public GrpcRecordHistoryServer(ILogger<GrpcRecordHistoryServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<RecordHistoryPageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new RecordHistoryPageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.RecordHistory.Features.GettingPageRecordHistory.V1.GetPageRecordHistories(request));
                res.Data = new RecordHistoryPageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(new RecordHistoryResponse
                {
                    Id = item.Id.ToString(),
                    EntityName = item.EntityName,
                    RecordId = item.RecordId.ToString(),
                    Field = item.Field,
                    OldValue = item.OldValue,
                    NewValue = item.NewValue,
                    ChangedBy = item.ChangedBy,
                    ChangedAt = item.ChangedAt.ToProtobufTimestampForceUtc(),
                }));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcRecordHistoryServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<RecordHistoryListResDtoMessage> GetAll(GetRecordHistoryRequest r, ServerCallContext context)
        {
            var res = new RecordHistoryListResDtoMessage { Status = 200, Data = new RecordHistoryListResDto() };
            try
            {
                var rows = await _mediator.Send(new GetRecordHistory(r.EntityName ?? "", GrpcErrors.ParseId(r.RecordId)));
                res.Data.Items.AddRange(rows.Select(h => new RecordHistoryResponse
                {
                    Id = h.Id.ToString(),
                    EntityName = h.EntityName,
                    RecordId = h.RecordId.ToString(),
                    Field = h.Field,
                    OldValue = h.OldValue,
                    NewValue = h.NewValue,
                    ChangedBy = h.ChangedBy,
                    ChangedAt = h.ChangedAt.ToProtobufTimestampForceUtc(),
                }));
            }
            catch (Exception ex)
            {
                GrpcErrors.Apply(_logger, nameof(GrpcRecordHistoryServer), nameof(GetAll), ex, context, res.Errors,
                    s => res.Status = s, t => res.Title = t);
            }
            return res;
        }
    }
}
