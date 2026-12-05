using CRM.EmailMessage.Features.CreatingEmailMessage.V1;
using CRM.EmailMessage.Features.GettingAllEmailMessage.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.EmailMessage
{
    /// <summary>An email recorded on a record: the record's id ("" for the others) and, for a reply, its task.</summary>
    public sealed record EmailMessageBody(string? Subject, string? Body, string? FromAddress, string? ToAddress, string? CcAddress,
        string? LeadId, string? ContactId, string? AccountId, string? OpportunityId, string? ParentTaskId);

    public sealed record EmailRecordBody(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId);

    /// <summary>
    /// The email log: <c>EmailMessages/v1</c> POST (record an email on a lead, contact, account or opportunity),
    /// <c>/GetAll</c> and <c>/all</c> POST (a record's emails).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/EmailMessages/v1")]
    public class EmailMessageRestEndpoints : RestControllerBase
    {
        public EmailMessageRestEndpoints(ILogger<EmailMessageRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] EmailMessageBody body, CancellationToken ct) =>
            Send(new CreateEmailMessage(body.Subject?.Trim() ?? "", body.Body, EmptyToNull(body.FromAddress), EmptyToNull(body.ToAddress),
                EmptyToNull(body.CcAddress), IdOrNull(body.LeadId), IdOrNull(body.ContactId), IdOrNull(body.AccountId),
                IdOrNull(body.OpportunityId), IdOrNull(body.ParentTaskId)), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] EmailRecordBody body, CancellationToken ct)
        {
            if (!body.LeadId.HasValue && !body.ContactId.HasValue && !body.AccountId.HasValue && !body.OpportunityId.HasValue)
                return System.Threading.Tasks.Task.FromResult<IResult>(Results.Json(new { items = Array.Empty<object>() }));
            return Send(new GetAllEmailMessage(body.LeadId, body.ContactId, body.AccountId, body.OpportunityId), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
        }

        private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }
}
