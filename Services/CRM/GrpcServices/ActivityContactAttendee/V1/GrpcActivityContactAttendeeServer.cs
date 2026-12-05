using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.ActivityContactAttendee.V1
{
    using App.Grpc.Protobuf.CRM.ActivityContactAttendee.v1;
    using App.Grpc.Protobuf.CRM.ActivityContactAttendee.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.ActivityContactAttendee.Features.CreatingActivityContactAttendee.V1;
    using CRM.ActivityContactAttendee.Features.DeletingActivityContactAttendee.V1;
    using CRM.ActivityContactAttendee.Features.GettingAllActivityContactAttendee.V1;
    using CRM.ActivityContactAttendee.Features.GettingByIdActivityContactAttendee.V1;
    using CRM.ActivityContactAttendee.Features.GettingAttendeeContacts.V1;

    /// <summary>
    /// The contacts invited to an activity. GetAll reads the filters "ActivityId" and "ContactId",
    /// like the lead attendees.
    /// </summary>
    public class GrpcActivityContactAttendeeServer : CRMActivityContactAttendees.CRMActivityContactAttendeesBase
    {
        private readonly ILogger<GrpcActivityContactAttendeeServer> _logger;
        private readonly IMediator _mediator;

        public GrpcActivityContactAttendeeServer(ILogger<GrpcActivityContactAttendeeServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static ActivityContactAttendeeResponse ToResponse(Guid id, Guid? activityId, Guid? contactId,
            IReadOnlyDictionary<Guid, AttendeeContact> contacts)
        {
            AttendeeContact? contact = null;
            if (contactId.HasValue) contacts.TryGetValue(contactId.Value, out contact);
            return new ActivityContactAttendeeResponse
            {
                Id = id.ToString(),
                ActivityId = activityId?.ToString(),
                ContactId = contactId?.ToString(),
                ContactFullName = contact?.FullName,
                ContactEmail = contact?.Email,
                ContactTitle = contact?.Title,
            };
        }

        private Task<Dictionary<Guid, AttendeeContact>> Contacts(IEnumerable<Guid?> ids) =>
            _mediator.Send(new GetAttendeeContacts(ids.Where(i => i.HasValue).Select(i => i!.Value).ToList()));

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcActivityContactAttendeeServer), action, ex, context, errors, setStatus, setTitle);

        public override async Task<ActivityContactAttendeeResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new ActivityContactAttendeeResDtoMessage() { Status = 200 };
            try
            {
                var x = await _mediator.Send(new GetByIdActivityContactAttendee(GrpcErrors.ParseId(r.Id)));
                res.Data = ToResponse(x.Id, x.ActivityId, x.ContactId, await Contacts(new[] { x.ContactId }));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ActivityContactAttendeeListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ActivityContactAttendeeListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var result = await _mediator.Send(new GetAllActivityContactAttendee(
                    GrpcErrors.GuidFilter(r.Filters, "ActivityId"), GrpcErrors.GuidFilter(r.Filters, "ContactId")));
                var contacts = await Contacts(result.Items.Select(i => i.ContactId));
                result.Items.ForEach(x => res.Data.Items.Add(ToResponse(x.Id, x.ActivityId, x.ContactId, contacts)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ActivityContactAttendeeResDtoMessage> Add(CreateActivityContactAttendeeRequest r, ServerCallContext context)
        {
            var res = new ActivityContactAttendeeResDtoMessage() { Status = 200 };
            try
            {
                var x = await _mediator.Send(new CreateActivityContactAttendee(
                    GrpcErrors.ParseId(r.ActivityId), GrpcErrors.ParseId(r.ContactId)));
                res.Data = ToResponse(x.Id, x.ActivityId, x.ContactId, await Contacts(new[] { x.ContactId }));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteActivityContactAttendee(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
