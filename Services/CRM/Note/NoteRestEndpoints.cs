using CRM.Note.Features.CreatingNote.V1;
using CRM.Note.Features.DeletingNote.V1;
using CRM.Note.Features.GettingAllNote.V1;
using CRM.Note.Features.UpdatingNote.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Note
{
    /// <summary>The record a note body names: one of its ids, flat ({ title, body, leadId }).</summary>
    public record NoteRecordBody(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? CampaignId, Guid? CaseId)
    {
        public NoteRecord Record => new(LeadId, ContactId, AccountId, OpportunityId, CampaignId, CaseId);
    }

    public sealed record CreateNoteBody(string? Title, string? Body, Guid? LeadId, Guid? ContactId, Guid? AccountId,
        Guid? OpportunityId, Guid? CampaignId, Guid? CaseId)
        : NoteRecordBody(LeadId, ContactId, AccountId, OpportunityId, CampaignId, CaseId);

    public sealed record UpdateNoteBody(Guid Id, string? Title, string? Body);

    /// <summary>
    /// A record's notes (lead, contact, account, opportunity, campaign, case): <c>Notes/v1</c> POST (create), PUT (edit,
    /// author only), <c>/{id}</c> DELETE (author only), <c>/GetAll</c> and <c>/all</c> POST (the record's notes, newest first).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Notes/v1")]
    public class NoteRestEndpoints : RestControllerBase
    {
        public NoteRestEndpoints(ILogger<NoteRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CreateNoteBody body, CancellationToken ct) =>
            Send(new CreateNote(body.Title ?? "", body.Body, body.Record), ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] UpdateNoteBody body, CancellationToken ct) =>
            Send(new UpdateNote(body.Id, body.Title ?? "", body.Body), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteNote(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] NoteRecordBody body, CancellationToken ct) =>
            Send(new GetAllNote(body.Record), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
