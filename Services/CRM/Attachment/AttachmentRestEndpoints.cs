using CRM.Attachment.Features.CreatingAttachment.V1;
using CRM.Attachment.Features.DeletingAttachment.V1;
using CRM.Attachment.Features.GettingAllAttachment.V1;
using CRM.Attachment.Features.GettingAttachmentContent.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Attachment
{
    /// <summary>
    /// An upload: the file as a base64 data: URL in <c>fileUrl</c> (kept on the server, at most 3 MB), or a plain link;
    /// and the one record it belongs to.
    /// </summary>
    public sealed record CreateAttachmentBody(string? FileName, string? FileUrl, long? FileSize, string? ContentType, string? Description,
        Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ActivityId, Guid? CampaignId, Guid? CaseId);

    public sealed record AttachmentRecordBody(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ActivityId,
        Guid? CampaignId, Guid? CaseId);

    /// <summary>
    /// A record's files: <c>Attachments/v1</c> POST (upload), <c>/{id}</c> DELETE, <c>/GetAll</c> and <c>/all</c> POST (the
    /// record's files, newest first, without their bytes), <c>/GetContent</c> POST (one file's bytes, base64).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Attachments/v1")]
    public class AttachmentRestEndpoints : RestControllerBase
    {
        public AttachmentRestEndpoints(ILogger<AttachmentRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        [RequestSizeLimit(6 * 1024 * 1024)] // a 3 MB file as base64 text, with room for the rest of the body
        public async System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CreateAttachmentBody body, CancellationToken ct)
        {
            byte[]? content = null;
            var fileUrl = body.FileUrl ?? "";
            var contentType = body.ContentType;
            try
            {
                if (AttachmentDataUrl.TryDecode(fileUrl, out var bytes, out var dataType))
                {
                    content = bytes;
                    fileUrl = "";
                    if (string.IsNullOrWhiteSpace(contentType)) contentType = dataType;
                }
            }
            catch (FluentValidation.ValidationException ex)
            {
                return Invalid("FileUrl", ex.Message);
            }
            return await Send(new CreateAttachment(body.FileName ?? "", fileUrl, body.FileSize, contentType, body.Description,
                body.LeadId, body.ContactId, body.AccountId, body.OpportunityId, body.ActivityId, body.CampaignId, body.CaseId, content), ct);
        }

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteAttachment(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] AttachmentRecordBody body, CancellationToken ct) =>
            Send(new GetAllAttachment(body.LeadId, body.ContactId, body.AccountId, body.OpportunityId, body.ActivityId, body.CampaignId, body.CaseId),
                ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));

        /// <summary>The file's bytes: { fileName, contentType, content } with content as base64 (System.Text.Json's byte[]).</summary>
        [HttpPost("GetContent")]
        public System.Threading.Tasks.Task<IResult> GetContent(string __tenant__, [FromBody] RestIdBody body, CancellationToken ct) =>
            Send(new GetAttachmentContent(body.Id), ct);
    }
}
