using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.ActivityLeadAttendee.V1
{
    using App.Grpc.Protobuf.CRM.ActivityLeadAttendee.v1;
    using App.Grpc.Protobuf.CRM.ActivityLeadAttendee.v1.DTO;
    using App.Grpc.Protobuf.Common.v1.DTO;
    using CRM.ActivityLeadAttendee;
    using CRM.ActivityLeadAttendee.Features.CreatingActivityLeadAttendee.V1;
    using CRM.ActivityLeadAttendee.Features.DeletingActivityLeadAttendee.V1;
    using CRM.ActivityLeadAttendee.Features.GettingAllActivityLeadAttendee.V1;
    using CRM.ActivityLeadAttendee.Features.GettingByIdActivityLeadAttendee.V1;

    /// <summary>
    /// The leads invited to an activity. GetAll reads the filters "ActivityId" and "LeadId", so the
    /// same call lists one meeting's lead attendees or every meeting one lead is invited to.
    /// </summary>
    public class GrpcActivityLeadAttendeeServer : CRMActivityLeadAttendees.CRMActivityLeadAttendeesBase
    {
        private readonly ILogger<GrpcActivityLeadAttendeeServer> _logger;
        private readonly IMediator _mediator;

        public GrpcActivityLeadAttendeeServer(ILogger<GrpcActivityLeadAttendeeServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static ActivityLeadAttendeeResponse ToResponse(ActivityLeadAttendeeResult x) => new()
        {
            Id = x.Id.ToString(),
            ActivityId = x.ActivityId?.ToString(),
            LeadId = x.LeadId?.ToString(),
            LeadFirstName = x.Lead?.FirstName,
            LeadLastName = x.Lead?.LastName,
            LeadCompany = x.Lead?.Company,
            ActivitySubject = x.Activity?.Subject,
            ActivityStartDateTime = x.Activity?.StartDateTime.ToProtobufTimestampForceUtc(),
        };

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcActivityLeadAttendeeServer), action, ex, context, errors, setStatus, setTitle);

        public override async Task<ActivityLeadAttendeeResDtoMessage> GetById(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new ActivityLeadAttendeeResDtoMessage() { Status = 200 };
            try { res.Data = ToResponse(await _mediator.Send(new GetByIdActivityLeadAttendee(GrpcErrors.ParseId(r.Id)))); }
            catch (Exception ex) { Fail(ex, context, nameof(GetById), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ActivityLeadAttendeeListResDtoMessage> GetAll(CommonGetAllReqDto r, ServerCallContext context)
        {
            var res = new ActivityLeadAttendeeListResDtoMessage() { Status = 200, Data = new() };
            try
            {
                var items = await _mediator.Send(new GetAllActivityLeadAttendee(
                    GrpcErrors.GuidFilter(r.Filters, "ActivityId"), GrpcErrors.GuidFilter(r.Filters, "LeadId")));
                items.ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<ActivityLeadAttendeeResDtoMessage> Add(CreateActivityLeadAttendeeRequest r, ServerCallContext context)
        {
            var res = new ActivityLeadAttendeeResDtoMessage() { Status = 200 };
            try
            {
                res.Data = ToResponse(await _mediator.Send(new CreateActivityLeadAttendee(
                    GrpcErrors.ParseId(r.ActivityId), GrpcErrors.ParseId(r.LeadId))));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        public override async Task<CommondEmptyResDtoMessage> Delete(CommonActionByIdReqDto r, ServerCallContext context)
        {
            var res = new CommondEmptyResDtoMessage() { Status = 200 };
            try { await _mediator.Send(new DeleteActivityLeadAttendee(GrpcErrors.ParseId(r.Id))); }
            catch (Exception ex) { Fail(ex, context, nameof(Delete), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
