using CRM.ActivityLeadAttendee.Features.CreatingActivityLeadAttendee.V1;
using CRM.ActivityLeadAttendee.Features.DeletingActivityLeadAttendee.V1;
using CRM.ActivityLeadAttendee.Features.GettingAllActivityLeadAttendee.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityLeadAttendee
{
    public sealed record ActivityLeadAttendeeBody(Guid? ActivityId, Guid? LeadId);

    /// <summary>
    /// A lead invited to a meeting: <c>ActivityLeadAttendees/v1</c> POST { activityId, leadId }, <c>/{id}</c> DELETE,
    /// <c>/GetAll</c> and <c>/all</c> POST { activityId } or { leadId } (as ActivityContactAttendees).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/ActivityLeadAttendees/v1")]
    public class ActivityLeadAttendeeRestEndpoints : RestControllerBase
    {
        public ActivityLeadAttendeeRestEndpoints(ILogger<ActivityLeadAttendeeRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] ActivityLeadAttendeeBody body, CancellationToken ct) =>
            Send(new CreateActivityLeadAttendee(body.ActivityId ?? Guid.Empty, body.LeadId ?? Guid.Empty), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteActivityLeadAttendee(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] ActivityLeadAttendeeBody body, CancellationToken ct) =>
            Send(new GetAllActivityLeadAttendee(body.ActivityId, body.LeadId), ct);
    }
}
