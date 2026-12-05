using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;

namespace CRM.GrpcServices.EmailMessage.V1
{
    using App.Grpc.Protobuf.CRM.EmailMessage.v1;
    using App.Grpc.Protobuf.CRM.EmailMessage.v1.DTO;
    using CRM.EmailMessage;
    using CRM.EmailMessage.Features.CreatingEmailMessage.V1;
    using CRM.EmailMessage.Features.GettingAllEmailMessage.V1;

    /// <summary>Emails logged against a lead, contact, account or opportunity.</summary>
    public class GrpcEmailMessageServer : CRMEmailMessages.CRMEmailMessagesBase
    {
        private readonly ILogger<GrpcEmailMessageServer> _logger;
        private readonly IMediator _mediator;

        public GrpcEmailMessageServer(ILogger<GrpcEmailMessageServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        private static EmailMessageResponse ToResponse(EmailMessageResult x) => new()
        {
            Id = x.Id.ToString(),
            Subject = x.Subject,
            Body = x.Body,
            FromAddress = x.FromAddress,
            ToAddress = x.ToAddress,
            CcAddress = x.CcAddress,
            Status = x.Status,
            SentDateTime = x.SentDateTime?.ToProtobufTimestampForceUtc(),
            LeadId = x.LeadId?.ToString(),
            ContactId = x.ContactId?.ToString(),
            AccountId = x.AccountId?.ToString(),
            OpportunityId = x.OpportunityId?.ToString(),
            ParentTaskId = x.ParentTaskId?.ToString(),
        };

        private static Guid? OptionalId(string? value) =>
            Guid.TryParse(value, out var id) && id != Guid.Empty ? id : null;

        private void Fail(Exception ex, ServerCallContext context, string action,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle) =>
            GrpcErrors.Apply(_logger, nameof(GrpcEmailMessageServer), action, ex, context, errors, setStatus, setTitle);

        public override async Task<EmailMessageResDtoMessage> Add(CreateEmailMessageRequest r, ServerCallContext context)
        {
            var res = new EmailMessageResDtoMessage { Status = 200 };
            try
            {
                res.Data = ToResponse(await _mediator.Send(new CreateEmailMessage(
                    r.Subject, r.Body, GrpcErrors.EmptyToNull(r.FromAddress), r.ToAddress, GrpcErrors.EmptyToNull(r.CcAddress),
                    OptionalId(r.LeadId), OptionalId(r.ContactId), OptionalId(r.AccountId), OptionalId(r.OpportunityId),
                    OptionalId(r.ParentTaskId))));
            }
            catch (Exception ex) { Fail(ex, context, nameof(Add), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }

        // One page, searched, filtered and sorted on the server (the lists page through it instead of loading everything).
        public override async Task<EmailMessagePageResDtoMessage> GetPage(CommonGetPageReqDto request, ServerCallContext context)
        {
            var res = new EmailMessagePageResDtoMessage { Status = 200 };
            try
            {
                var page = await _mediator.Send(new CRM.EmailMessage.Features.GettingPageEmailMessage.V1.GetPageEmailMessages(request));
                res.Data = new EmailMessagePageResDto { PageInfo = page.PageInfo };
                page.Items.ForEach(item => res.Data.Items.Add(ToResponse(item)));
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcEmailMessageServer), nameof(GetPage), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<EmailMessageListResDtoMessage> GetAll(GetEmailMessagesRequest r, ServerCallContext context)
        {
            var res = new EmailMessageListResDtoMessage { Status = 200, Data = new() };
            try
            {
                var items = await _mediator.Send(new GetAllEmailMessage(
                    OptionalId(r.LeadId), OptionalId(r.ContactId), OptionalId(r.AccountId), OptionalId(r.OpportunityId)));
                items.ForEach(x => res.Data.Items.Add(ToResponse(x)));
            }
            catch (Exception ex) { Fail(ex, context, nameof(GetAll), res.Errors, s => res.Status = s, t => res.Title = t); }
            return res;
        }
    }
}
