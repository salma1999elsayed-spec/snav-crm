using CRM.ActivityContactAttendee.Features.CreatingActivityContactAttendee.V1;
using CRM.ActivityContactAttendee.Features.DeletingActivityContactAttendee.V1;
using CRM.ActivityContactAttendee.Features.GettingAllActivityContactAttendee.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityContactAttendee
{
    public sealed record ActivityContactAttendeeBody(Guid? ActivityId, Guid? ContactId);

    /// <summary>
    /// A contact attending a meeting: <c>ActivityContactAttendees/v1</c> POST { activityId, contactId }, <c>/{id}</c> DELETE,
    /// <c>/GetAll</c> and <c>/all</c> POST { activityId } or { contactId }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/ActivityContactAttendees/v1")]
    public class ActivityContactAttendeeRestEndpoints : RestControllerBase
    {
        public ActivityContactAttendeeRestEndpoints(ILogger<ActivityContactAttendeeRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] ActivityContactAttendeeBody body, CancellationToken ct) =>
            Send(new CreateActivityContactAttendee(body.ActivityId ?? Guid.Empty, body.ContactId ?? Guid.Empty), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteActivityContactAttendee(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] ActivityContactAttendeeBody body, CancellationToken ct) =>
            Send(new GetAllActivityContactAttendee(body.ActivityId, body.ContactId), ct);
    }
}
