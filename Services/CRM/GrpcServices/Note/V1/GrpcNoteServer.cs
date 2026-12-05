using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.Note.V1
{
    using App.Grpc.Protobuf.Common.v1.DTO;
    using App.Grpc.Protobuf.CRM.Note.v1;
    using App.Grpc.Protobuf.CRM.Note.v1.DTO;
    using CRM.Note;
    using CRM.Note.Features.CreatingNote.V1;
    using CRM.Note.Features.DeletingNote.V1;
    using CRM.Note.Features.GettingAllNote.V1;
    using CRM.Note.Features.UpdatingNote.V1;

    /// <summary>Notes on a lead, contact, account, opportunity, campaign or case.</summary>
    public class GrpcNoteServer : CRMNotes.CRMNotesBase
    {
        private readonly ILogger<GrpcNoteServer> _logger;
        private readonly IMediator _mediator;

        public GrpcNoteServer(ILogger<GrpcNoteServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static Guid? OptionalId(string? id) => string.IsNullOrWhiteSpace(id) ? null : GrpcErrors.ParseId(id);

        private static NoteResponse ToResponse(NoteResult x) => new()
        {
            Id = x.Id.ToString(),
            Title = x.Title,
            Body = x.Body,
            LeadId = x.LeadId?.ToString(),
            ContactId = x.ContactId?.ToString(),
            AccountId = x.AccountId?.ToString(),
            OpportunityId = x.OpportunityId?.ToString(),
            CampaignId = x.CampaignId?.ToString(),
            CaseId = x.CaseId?.ToString(),
            CreatedBy = x.CreatedBy,
            CreatedAt = x.CreatedAt.ToProtobufTimestampForceUtc(),
            LastModified = x.LastModified?.ToProtobufTimestampForceUtc(),
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcNoteServer), action, ex, context, errors, setStatus, setTitle);

        public override async Task<NoteResDtoMessage> Add(CreateNoteRequest r, ServerCallContext context)
        {
            var res = new NoteResDtoMessage { Status = 200 };
            try
            {
                var record = new NoteRecord(OptionalId(r.LeadId), OptionalId(r.ContactId), OptionalId(r.AccountId),
                    OptionalId(r.OpportunityId), OptionalId(r.CampaignId), OptionalId(r.CaseId));
                res.Data = ToResponse(await _mediator.Send(new CreateNote(r.Title ?? "", r.Body, record)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<NoteResDtoMessage> Update(UpdateNoteRequest r, ServerCallContext context)
        {
            var res = new NoteResDtoMessage { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new UpdateNote(GrpcErrors.ParseId(r.Id), r.Title ?? "", r.Body))); }
            catch (Exception ex) { Fail(ex, context, nameof(Update), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage { Status = 200 };
            try { await _mediator.Send(new DeleteNote(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<NotePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new NotePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.Note.Features.GettingPageNote.V1.GetPageNotes(request));
                res.Data = new NotePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(ToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcNoteServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<NoteListResDtoMessage> GetAll(GetNotesRequest r, ServerCallContext context)
        {
            var res = new NoteListResDtoMessage { Status = 200, Data = new() };
            try
            {
                var record = new NoteRecord(OptionalId(r.LeadId), OptionalId(r.ContactId), OptionalId(r.AccountId),
                    OptionalId(r.OpportunityId), OptionalId(r.CampaignId), OptionalId(r.CaseId));
                var items = await _mediator.Send(new GetAllNote(record));
                res.Data.Items.AddRange(items.Select(ToResponse));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
