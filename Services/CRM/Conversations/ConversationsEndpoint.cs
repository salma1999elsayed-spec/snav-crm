using System.Linq.Expressions;
using BuildingBlocks.Core.Model;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.CustomFields;
using CRM.Data;
using CRM.Leads.Features.CreatingLead.V1;
using CRM.Shared;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CRM.Conversations
{
    /// <summary>The records a conversation can be linked to.</summary>
    public enum ConversationLinkType
    {
        Lead,
        Contact,
        Account,
        Opportunity,
        Case,
        Order,
    }

    public sealed record ConversationReplyBody(string? Text);

    /// <summary>The new assignee, or null to unassign.</summary>
    public sealed record ConversationAssignBody(string? OwnerId);

    public sealed record ConversationLinkBody(string? RecordType, Guid? RecordId);

    /// <summary>Optional overrides; anything not sent comes from the conversation (see the create-lead action).</summary>
    public sealed record ConversationCreateLeadBody(string? FirstName, string? LastName, string? Company, string? Email, string? Phone);

    /// <summary>Optional overrides for create-case; anything not sent comes from the conversation.</summary>
    public sealed record ConversationCreateCaseBody(string? Subject, string? Description, string? Priority);

    /// <summary>Optional overrides for create-contact; the account is the one given, else the linked one.</summary>
    public sealed record ConversationCreateContactBody(string? FirstName, string? LastName, string? Email, string? Phone, Guid? AccountId);

    public sealed record ConversationView(Guid Id, Guid ChannelAccountId, string? ChannelType, string? ChannelName, string CustomerHandle,
        string? CustomerDisplayName, string Status, string? OwnerId, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId,
        DateTime? LastMessageAt, string? LastMessagePreview, DateTime? FirstInboundAt, DateTime? FirstResponseDueAt,
        DateTime? FirstResponseAt, bool IsSlaBreached, int UnreadCount, DateTime CreatedAt, Guid? CaseId, Guid? OrderId, string? Subject);

    public sealed record ConversationMessageView(Guid Id, string Direction, string Body, string? SenderHandle, string? SenderName,
        string? AuthorUserId, string DeliveryStatus, string? ErrorMessage, DateTime CreatedAt, int SendAttempts, DateTime? NextAttemptAt);

    public sealed record ConversationDetailView(ConversationView Conversation, IReadOnlyList<ConversationMessageView> Messages);

    public sealed record ConversationPage(IReadOnlyList<ConversationView> Items, int TotalCount, int PageIndex, int PageSize);

    /// <summary>
    /// The conversations staff work on (CRM.Conversation), api/{tenant}/CRM/Conversations/v1. Staff tokens only (the
    /// fallback policy: no token 401; portal tokens and API keys 403). Who sees a conversation: unassigned ones every
    /// staff user (v1), assigned ones the assignee's team as for other owned records (themselves, their reports,
    /// their managed department; everyone for CRM.Admin). One that cannot be seen, or is another tenant's, is a 404.
    /// Everyone who sees one can reply, change its status, mark it read and link it; assigning follows the owner
    /// reassignment rule. Messages are never audited or logged; the conversation's changes are (but not its rolling
    /// last-message, preview and unread fields).
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Conversations/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Staff)]
    public class ConversationsEndpoint : ServiceControllerBase
    {
        public const int DefaultPageSize = 25;
        public const int MaxPageSize = 100;
        public const int SearchMaxLength = 200;
        public const int ReplyMaxLength = 10_000;
        public const string NotProvided = "Not provided";

        private readonly ApplicationDbContext _db;
        private readonly IRecordVisibility _visibility;
        private readonly ICurrentTenantAndUserProvider _caller;
        private readonly CRM.Realtime.ICrmRealtime _realtime;

        public ConversationsEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, IRecordVisibility visibility,
            ICurrentTenantAndUserProvider caller, CRM.Realtime.ICrmRealtime realtime) : base(logger)
        {
            _db = db;
            _visibility = visibility;
            _caller = caller;
            _realtime = realtime;
        }

        /// <summary>The workspace hint that a conversation changed (sent after the change is saved).</summary>
        private System.Threading.Tasks.Task HintAsync(Guid conversationId, string reason) =>
            _realtime.ConversationUpdatedAsync(_caller.GetCurrentTenantId() ?? string.Empty, conversationId, reason);

        /// <summary>
        /// GET …?status=Open,Pending&amp;channelAccountId=&amp;channelType=&amp;ownerId=&amp;unassigned=true&amp;slaBreached=true
        /// &amp;search=&amp;pageIndex=1&amp;pageSize=25: newest activity first.
        /// </summary>
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, [FromQuery] string? status, [FromQuery] Guid? channelAccountId,
            [FromQuery] string? channelType, [FromQuery] string? ownerId, [FromQuery] bool? unassigned, [FromQuery] bool? slaBreached,
            [FromQuery] string? search, [FromQuery] int? pageIndex, [FromQuery] int? pageSize, CancellationToken ct)
        {
            var errors = new Dictionary<string, string[]>();
            var statuses = new List<ConversationStatus>();
            foreach (var part in (status ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (CustomFieldRules.TryParse<ConversationStatus>(part, out var parsed)) statuses.Add(parsed);
                else errors["status"] = new[] { $"Status must be one or more of: {CustomFieldRules.Names<ConversationStatus>()}." };
            }
            ChannelType? type = null;
            if (!string.IsNullOrWhiteSpace(channelType))
            {
                if (CustomFieldRules.TryParse<ChannelType>(channelType, out var parsed)) type = parsed;
                else errors["channelType"] = new[] { $"ChannelType must be one of: {CustomFieldRules.Names<ChannelType>()}." };
            }
            if (unassigned == true && !string.IsNullOrWhiteSpace(ownerId))
                errors["ownerId"] = new[] { "Filter by an owner or by unassigned, not both." };
            var term = search?.Trim() ?? string.Empty;
            if (term.Length > SearchMaxLength) errors["search"] = new[] { $"At most {SearchMaxLength} characters." };
            var page = pageIndex ?? 1;
            var size = pageSize ?? DefaultPageSize;
            if (page < 1) errors["pageIndex"] = new[] { "PageIndex starts at 1." };
            if (size is < 1 or > MaxPageSize) errors["pageSize"] = new[] { $"PageSize is 1 to {MaxPageSize}." };
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            var query = await VisibleAsync(ct);
            if (statuses.Count > 0) query = query.Where(c => statuses.Contains(c.Status));
            if (channelAccountId is { } account) query = query.Where(c => c.ChannelAccountId == account);
            if (type is { } t) query = query.Where(c => _db.Set<ChannelAccount>().Any(a => a.Id == c.ChannelAccountId && a.ChannelType == t));
            if (unassigned == true) query = query.Where(c => c.OwnerId == null);
            else if (unassigned == false) query = query.Where(c => c.OwnerId != null);
            if (!string.IsNullOrWhiteSpace(ownerId)) { var owner = ownerId.Trim(); query = query.Where(c => c.OwnerId == owner); }
            if (slaBreached is { } breached) query = query.Where(c => c.IsSlaBreached == breached);
            if (term.Length > 0)
            {
                query = query.Where(c => c.CustomerHandle.Contains(term)
                                         || (c.CustomerDisplayName != null && c.CustomerDisplayName.Contains(term))
                                         || (c.LastMessagePreview != null && c.LastMessagePreview.Contains(term)));
            }

            var total = await query.CountAsync(ct);
            var rows = await query
                .OrderByDescending(c => c.LastMessageAt ?? c.CreatedAt).ThenByDescending(c => c.Id)
                .Skip((page - 1) * size).Take(size)
                .ToListAsync(ct);
            return Results.Json(new ConversationPage(await ViewsAsync(rows, ct), total, page, size));
        }

        /// <summary>The conversation and its messages, oldest first.</summary>
        [HttpGet("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await FindAsync(id, tracked: false, ct) is not { } conversation) return NotFound(id);
            return Results.Json(new ConversationDetailView((await ViewsAsync(new[] { conversation }, ct))[0], await MessagesAsync(id, ct)));
        }

        [HttpGet("{id:guid}/messages")]
        public async System.Threading.Tasks.Task<IResult> Messages(string __tenant__, Guid id, CancellationToken ct) =>
            await FindAsync(id, tracked: false, ct) is null ? NotFound(id) : Results.Json(await MessagesAsync(id, ct));

        /// <summary>
        /// A reply: an outbound message, saved Queued, then dispatched at once (<see cref="OutboundMessageDispatcher"/>;
        /// the answer has its status afterwards: Sent, or Failed and retried by the sweep). The first reply sets FirstResponseAt; one
        /// after the due time marks the SLA breached (a breach is never undone). Replying reads the conversation.
        /// </summary>
        [HttpPost("{id:guid}/replies")]
        public async System.Threading.Tasks.Task<IResult> Reply(string __tenant__, Guid id, [FromBody] ConversationReplyBody? body, CancellationToken ct)
        {
            var text = body?.Text?.Trim() ?? string.Empty;
            if (text.Length == 0 || text.Length > ReplyMaxLength)
            {
                return Invalid("text", $"A reply needs text (at most {ReplyMaxLength} characters).");
            }
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (conversation.Status == ConversationStatus.Closed)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "ConversationClosed",
                    detail: "This conversation is closed. Reopen it to reply.");
            }

            var now = DateTime.UtcNow;
            var message = new ConversationMessage
            {
                Id = Guid.NewGuid(),
                ConversationId = conversation.Id,
                ChannelAccountId = conversation.ChannelAccountId,
                Direction = MessageDirection.Outbound,
                Body = text,
                AuthorUserId = _caller.GetCurrentUserId(),
                SenderName = User.FindFirst("name")?.Value is { Length: > 0 and <= 200 } name ? name : null,
                DeliveryStatus = MessageDeliveryStatus.Queued,
                CreatedAt = now,
                NextAttemptAt = now + OutboundMessageDispatcher.DispatchGrace, // the sweep's, if the dispatch below does not run
            };
            _db.Add(message);
            if (conversation.FirstResponseAt is null && conversation.FirstInboundAt is not null)
            {
                conversation.FirstResponseAt = now;
                if (conversation.FirstResponseDueAt is { } due && now > due) conversation.IsSlaBreached = true;
            }
            conversation.LastMessageAt = now;
            conversation.LastMessagePreview = ChannelDeliveryProcessor.Preview(text);
            conversation.UnreadCount = 0;
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Conversation {ConversationId}: reply {MessageId} queued by {UserId}", id, message.Id, _caller.GetCurrentUserId());
            var tenantId = _caller.GetCurrentTenantId()!;
            await _realtime.MessageCreatedAsync(tenantId, id, message.Id, MessageDirection.Outbound);
            await HintAsync(id, CRM.Realtime.ConversationReasons.Message);

            // Sent at once, as inbound deliveries are processed: in its own scope, not tied to the request (the caller
            // hanging up does not stop it). A failure stays on the message and is retried by the dispatch sweep.
            try
            {
                using (HttpContext.RequestServices.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(tenantId))
                await using (var scope = HttpContext.RequestServices.GetRequiredService<IServiceScopeFactory>().CreateAsyncScope())
                {
                    await scope.ServiceProvider.GetRequiredService<OutboundMessageDispatcher>().DispatchAsync(message.Id, CancellationToken.None);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Conversation {ConversationId}: reply {MessageId} left to the dispatch sweep", id, message.Id);
            }
            var stored = await _db.Set<ConversationMessage>().AsNoTracking().FirstAsync(m => m.Id == message.Id, CancellationToken.None);
            return Results.Json(MessageView(stored), statusCode: StatusCodes.Status201Created);
        }

        /// <summary>
        /// Assigns (or, with a null owner, unassigns). A CRM admin: any conversation, to any user of the workspace.
        /// Anyone else: an unassigned conversation or one their team has, to themselves or a member of their team.
        /// </summary>
        [HttpPost("{id:guid}/assign")]
        public async System.Threading.Tasks.Task<IResult> Assign(string __tenant__, Guid id, [FromBody] ConversationAssignBody? body, CancellationToken ct)
        {
            var newOwner = string.IsNullOrWhiteSpace(body?.OwnerId) ? null : body.OwnerId.Trim();
            if (newOwner is not null && (newOwner.Length > 250 || !VisibleOwners.IsRealUserId(newOwner)))
            {
                return Invalid("ownerId", "OwnerId must be a real user id, or null to unassign.");
            }
            var visible = await _visibility.GetAsync(ct);
            if (visible.UserId is null)
            {
                return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Unauthorized", detail: "A signed-in user is required.");
            }
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);

            if (!visible.All)
            {
                if (conversation.OwnerId is not null && !InTeam(visible, conversation.OwnerId))
                {
                    return Forbidden("Only the assignee's team or an admin can reassign this conversation.");
                }
                if (newOwner is not null && !InTeam(visible, newOwner))
                {
                    return Forbidden("You can only assign a conversation to yourself or a member of your team.");
                }
            }
            else if (newOwner is not null && !await _db.Set<CRM.UserManagement.Models.UserManagement>().AsNoTracking()
                         .AnyAsync(u => u.UserId == newOwner, ct))
            {
                return Invalid("ownerId", $"User {newOwner} is not a user of this workspace.");
            }

            if (conversation.OwnerId != newOwner)
            {
                conversation.OwnerId = newOwner;
                await _db.SaveChangesAsync(ct);
                await HintAsync(id, CRM.Realtime.ConversationReasons.Assigned);
            }
            return await ViewResultAsync(conversation, ct);
        }

        [HttpPost("{id:guid}/close")]
        public System.Threading.Tasks.Task<IResult> Close(string __tenant__, Guid id, CancellationToken ct) => SetStatusAsync(id, ConversationStatus.Closed, ct);

        [HttpPost("{id:guid}/reopen")]
        public System.Threading.Tasks.Task<IResult> Reopen(string __tenant__, Guid id, CancellationToken ct) => SetStatusAsync(id, ConversationStatus.Open, ct);

        /// <summary>Waiting on the customer.</summary>
        [HttpPost("{id:guid}/pending")]
        public System.Threading.Tasks.Task<IResult> Pending(string __tenant__, Guid id, CancellationToken ct) => SetStatusAsync(id, ConversationStatus.Pending, ct);

        /// <summary>UnreadCount back to 0 (not audited).</summary>
        [HttpPost("{id:guid}/mark-read")]
        public async System.Threading.Tasks.Task<IResult> MarkRead(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (conversation.UnreadCount != 0)
            {
                conversation.UnreadCount = 0;
                await _db.SaveChangesAsync(ct);
                await HintAsync(id, CRM.Realtime.ConversationReasons.Read);
            }
            return await ViewResultAsync(conversation, ct);
        }

        /// <summary>
        /// Links one record: <c>{ recordType: Lead|Contact|Account|Opportunity|Case|Order, recordId }</c>. The record must exist in
        /// this workspace and be visible to the caller (the lists' rule; ERP accounts and contacts are for everyone).
        /// </summary>
        [HttpPut("{id:guid}/link")]
        public async System.Threading.Tasks.Task<IResult> Link(string __tenant__, Guid id, [FromBody] ConversationLinkBody? body, CancellationToken ct)
        {
            if (!CustomFieldRules.TryParse<ConversationLinkType>(body?.RecordType, out var type))
            {
                return Invalid("recordType", $"RecordType must be one of: {CustomFieldRules.Names<ConversationLinkType>()}.");
            }
            if (body!.RecordId is not { } recordId || recordId == Guid.Empty) return Invalid("recordId", "RecordId is required.");
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (!await CanSeeRecordAsync(type, recordId, ct))
            {
                return Invalid("recordId", $"No {type} {recordId} that you can see in this workspace.");
            }
            SetLink(conversation, type, recordId);
            await _db.SaveChangesAsync(ct);
            await HintAsync(id, CRM.Realtime.ConversationReasons.Linked);
            return await ViewResultAsync(conversation, ct);
        }

        [HttpDelete("{id:guid}/link/{recordType}")]
        public async System.Threading.Tasks.Task<IResult> Unlink(string __tenant__, Guid id, string recordType, CancellationToken ct)
        {
            if (!CustomFieldRules.TryParse<ConversationLinkType>(recordType, out var type))
            {
                return Invalid("recordType", $"RecordType must be one of: {CustomFieldRules.Names<ConversationLinkType>()}.");
            }
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            SetLink(conversation, type, null);
            await _db.SaveChangesAsync(ct);
            await HintAsync(id, CRM.Realtime.ConversationReasons.Linked);
            return await ViewResultAsync(conversation, ct);
        }

        /// <summary>
        /// Creates a Lead from the customer and links it, in one save, through the usual lead creation (validation,
        /// duplicate e-mail/phone check, default state, assignment rules; the caller owns it). Names come from the
        /// display name ("Jane Q Doe": first "Jane Q", last "Doe"), the e-mail from CustomerEmail (LinkedIn Lead Gen) or
        /// the handle, the phone from the handle (not a URN); a missing last
        /// name or company is "Not provided". The body may set any of them. 409 when a lead is already linked, or when
        /// a lead with that e-mail or phone exists (link that one instead).
        /// </summary>
        [HttpPost("{id:guid}/create-lead")]
        public async System.Threading.Tasks.Task<IResult> CreateLead(string __tenant__, Guid id, [FromBody] ConversationCreateLeadBody? body, CancellationToken ct)
        {
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (conversation.LeadId is not null)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "LeadAlreadyLinked",
                    detail: "This conversation is already linked to a lead. Unlink it first.");
            }

            var channelType = await _db.Set<ChannelAccount>().AsNoTracking().Where(a => a.Id == conversation.ChannelAccountId)
                .Select(a => (ChannelType?)a.ChannelType).FirstOrDefaultAsync(ct);
            var nameParts = (conversation.CustomerDisplayName ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var handle = conversation.CustomerHandle.Trim();
            var command = new CreateLead(
                FirstName: Pick(body?.FirstName, nameParts.Length > 1 ? string.Join(' ', nameParts[..^1]) : nameParts.FirstOrDefault()) ?? NotProvided,
                LastName: Pick(body?.LastName, nameParts.Length > 1 ? nameParts[^1] : null) ?? NotProvided,
                Company: Pick(body?.Company, null) ?? NotProvided,
                Salutation: null, Title: null, Website: null, Code: null,
                Description: $"Created from a {channelType?.ToString() ?? "channel"} conversation.",
                ArabicDescription: null, Amount: null, ExpectedCloseDate: null, Note: null,
                Phone: Pick(body?.Phone, ChannelDeliveryProcessor.IsPhoneHandle(handle) ? handle : null),
                // A LinkedIn Lead Gen form's e-mail, else an e-mail handle.
                Email: Pick(body?.Email, conversation.CustomerEmail ?? (handle.Contains('@') ? handle : null)),
                Street: null, City: null, StateProvince: null, Country: null, ZipPostalCode: null, Industry: null,
                NumberOfEmployees: null, AnnualRevenue: null, EmailOptOut: false, LeadSourceId: null, CurrencyId: null,
                AccountId: null, LeadTypeId: null, AssignTo: null,
                // Channel attribution (B1): the conversation's channel; Unknown if its channel account is gone.
                SourceChannel: channelType is { } type ? SourceChannels.FromChannelType(type) : SourceChannels.Unknown);

            var validation = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateLead>>().ValidateAsync(command, ct);
            if (!validation.IsValid)
            {
                validation.AddToModelState(ModelState);
                return Results.BadRequest(new ValidationProblemDetails(ModelState));
            }

            conversation.LeadId = command.Id; // saved with the lead, by the lead creation's save
            try
            {
                await Mediator.Send(command, ct);
            }
            catch (CRM.Leads.Exceptions.LeadAlreadyExistsException ex)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "DuplicateLead",
                    detail: $"{ex.Message} Link that lead instead.");
            }
            _logger.LogInformation("Conversation {ConversationId}: lead {LeadId} created by {UserId}", id, command.Id, _caller.GetCurrentUserId());
            await HintAsync(id, CRM.Realtime.ConversationReasons.Linked);
            var view = (await ViewsAsync(new[] { conversation }, ct))[0];
            return Results.Json(view, statusCode: StatusCodes.Status201Created);
        }

        /// <summary>
        /// Opens a support Case about the conversation and links it, through the usual case creation (SLA due date by
        /// priority). Subject: the body's, else the e-mail subject, else "{Channel} conversation with {customer}";
        /// description: the body's, else the customer's latest message; priority Medium unless given (Low, Medium,
        /// High); origin the channel ("WhatsApp", "Email"…); the linked contact and account; the caller owns it.
        /// 409 when a case is already linked.
        /// </summary>
        [HttpPost("{id:guid}/create-case")]
        public async System.Threading.Tasks.Task<IResult> CreateCase(string __tenant__, Guid id, [FromBody] ConversationCreateCaseBody? body, CancellationToken ct)
        {
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (conversation.CaseId is not null)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "CaseAlreadyLinked",
                    detail: "This conversation already has a case. Unlink it first.");
            }
            var priority = Pick(body?.Priority, null) ?? "Medium";
            if (!CasePriorities.Contains(priority, StringComparer.Ordinal))
            {
                return Invalid("priority", $"Priority must be one of: {string.Join(", ", CasePriorities)}.");
            }

            var channelType = await ChannelTypeOfAsync(conversation, ct);
            var customer = conversation.CustomerDisplayName ?? conversation.CustomerHandle;
            var latestInbound = await _db.Set<ConversationMessage>().AsNoTracking()
                .Where(m => m.ConversationId == id && m.Direction == MessageDirection.Inbound)
                .OrderByDescending(m => m.CreatedAt).Select(m => m.Body).FirstOrDefaultAsync(ct);
            var subject = Pick(body?.Subject, conversation.Subject) ?? $"{channelType?.ToString() ?? "Channel"} conversation with {customer}";
            var description = Pick(body?.Description, latestInbound is null ? null : $"{customer} wrote:\n{latestInbound}");
            if (subject.Length > CaseSubjectMaxLength) subject = subject[..CaseSubjectMaxLength];
            if (description is { Length: > CaseDescriptionMaxLength }) description = description[..CaseDescriptionMaxLength];

            var command = new CRM.Case.Features.CreatingCase.V1.CreateCase(subject, description, priority, "New",
                channelType?.ToString(), conversation.AccountId, conversation.ContactId, _caller.GetCurrentUserId());
            var validation = await HttpContext.RequestServices.GetRequiredService<IValidator<CRM.Case.Features.CreatingCase.V1.CreateCase>>()
                .ValidateAsync(command, ct);
            if (!validation.IsValid)
            {
                validation.AddToModelState(ModelState);
                return Results.BadRequest(new ValidationProblemDetails(ModelState));
            }

            // Linked once the case exists (as create-contact).
            await Mediator.Send(command, ct);
            conversation.CaseId = command.Id;
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Conversation {ConversationId}: case {CaseId} created by {UserId}", id, command.Id, _caller.GetCurrentUserId());
            await HintAsync(id, CRM.Realtime.ConversationReasons.Linked);
            return Results.Json((await ViewsAsync(new[] { conversation }, ct))[0], statusCode: StatusCodes.Status201Created);
        }

        /// <summary>
        /// Creates a Contact for the customer and links it (and the account, when it was given and not linked yet),
        /// through the usual contact creation (a contact belongs to an account and needs an e-mail or phone; the caller
        /// owns it). Names, e-mail and phone come from the conversation as for create-lead. The account: the body's,
        /// else the linked one; with neither, 400 on accountId. 409 when a contact is already linked.
        /// </summary>
        [HttpPost("{id:guid}/create-contact")]
        public async System.Threading.Tasks.Task<IResult> CreateContact(string __tenant__, Guid id, [FromBody] ConversationCreateContactBody? body, CancellationToken ct)
        {
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (conversation.ContactId is not null)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "ContactAlreadyLinked",
                    detail: "This conversation is already linked to a contact. Unlink it first.");
            }
            var accountId = body?.AccountId is { } given && given != Guid.Empty ? given : conversation.AccountId;
            if (accountId is null)
            {
                return Invalid("accountId", "A contact belongs to an account: link the customer's account first, or choose one.");
            }
            if (!await CanSeeRecordAsync(ConversationLinkType.Account, accountId.Value, ct))
            {
                return Invalid("accountId", $"No account {accountId} that you can see in this workspace.");
            }

            var nameParts = (conversation.CustomerDisplayName ?? string.Empty).Split(' ', StringSplitOptions.RemoveEmptyEntries);
            var handle = conversation.CustomerHandle.Trim();
            var command = new CRM.Contact.Features.CreatingContact.V1.CreateContact(
                Code: null, AccountId: accountId, Title: null, Salutation: null,
                FirstName: Pick(body?.FirstName, nameParts.Length > 1 ? string.Join(' ', nameParts[..^1]) : null),
                LastName: Pick(body?.LastName, nameParts.Length > 0 ? nameParts[^1] : null) ?? NotProvided,
                Email: Pick(body?.Email, conversation.CustomerEmail ?? (handle.Contains('@') ? handle : null)),
                Phone: Pick(body?.Phone, ChannelDeliveryProcessor.IsPhoneHandle(handle) ? handle : null),
                PhoneExtension: null, Fax: null, Mobile: null, Position: null, ReportsTo: null,
                Description: $"Created from a {(await ChannelTypeOfAsync(conversation, ct))?.ToString() ?? "channel"} conversation.",
                MailingStreet: null, MailingCity: null, MailingState: null, MailingZip: null, MailingCountry: null, LeadSourceId: null);
            var validation = await HttpContext.RequestServices.GetRequiredService<IValidator<CRM.Contact.Features.CreatingContact.V1.CreateContact>>()
                .ValidateAsync(command, ct);
            if (!validation.IsValid)
            {
                validation.AddToModelState(ModelState);
                return Results.BadRequest(new ValidationProblemDetails(ModelState));
            }

            // Linked once the contact exists, by the id the contact creation gave it (it does not use the command's).
            var created = await Mediator.Send(command, ct);
            if (!Guid.TryParse(created?.Id, out var contactId))
            {
                throw new InvalidOperationException("The contact creation answered without the new contact's id.");
            }
            conversation.ContactId = contactId;
            conversation.AccountId ??= accountId;
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Conversation {ConversationId}: contact {ContactId} created by {UserId}", id, contactId, _caller.GetCurrentUserId());
            await HintAsync(id, CRM.Realtime.ConversationReasons.Linked);
            return Results.Json((await ViewsAsync(new[] { conversation }, ct))[0], statusCode: StatusCodes.Status201Created);
        }

        /// <summary>The case priorities (the case form's).</summary>
        public static readonly IReadOnlyList<string> CasePriorities = new[] { "Low", "Medium", "High" };
        public const int CaseSubjectMaxLength = 200;
        public const int CaseDescriptionMaxLength = 4000;

        // ---- helpers ----

        private System.Threading.Tasks.Task<ChannelType?> ChannelTypeOfAsync(Conversation conversation, CancellationToken ct) =>
            _db.Set<ChannelAccount>().AsNoTracking().Where(a => a.Id == conversation.ChannelAccountId)
                .Select(a => (ChannelType?)a.ChannelType).FirstOrDefaultAsync(ct);

        private async System.Threading.Tasks.Task<IQueryable<Conversation>> VisibleAsync(CancellationToken ct)
        {
            var visible = await _visibility.GetAsync(ct);
            // Unassigned conversations are for every staff user in v1.
            return _db.Set<Conversation>().VisibleTo(visible, c => c.OwnerId, c => c.OwnerId == null);
        }

        private async System.Threading.Tasks.Task<Conversation?> FindAsync(Guid id, bool tracked, CancellationToken ct)
        {
            var query = await VisibleAsync(ct);
            return await (tracked ? query : query.AsNoTracking()).FirstOrDefaultAsync(c => c.Id == id, ct);
        }

        private async System.Threading.Tasks.Task<IResult> SetStatusAsync(Guid id, ConversationStatus status, CancellationToken ct)
        {
            if (await FindAsync(id, tracked: true, ct) is not { } conversation) return NotFound(id);
            if (conversation.Status != status)
            {
                conversation.Status = status;
                await _db.SaveChangesAsync(ct);
                await HintAsync(id, CRM.Realtime.ConversationReasons.Status);
            }
            return await ViewResultAsync(conversation, ct);
        }

        private async System.Threading.Tasks.Task<IResult> ViewResultAsync(Conversation conversation, CancellationToken ct) =>
            Results.Json((await ViewsAsync(new[] { conversation }, ct))[0]);

        private async System.Threading.Tasks.Task<IReadOnlyList<ConversationView>> ViewsAsync(IReadOnlyList<Conversation> rows, CancellationToken ct)
        {
            var accountIds = rows.Select(c => c.ChannelAccountId).Distinct().ToList();
            var channels = await _db.Set<ChannelAccount>().AsNoTracking().Where(a => accountIds.Contains(a.Id))
                .Select(a => new { a.Id, a.ChannelType, a.Name }).ToDictionaryAsync(a => a.Id, ct);
            return rows.Select(c =>
            {
                channels.TryGetValue(c.ChannelAccountId, out var channel);
                return new ConversationView(c.Id, c.ChannelAccountId, channel?.ChannelType.ToString(), channel?.Name, c.CustomerHandle,
                    c.CustomerDisplayName, c.Status.ToString(), c.OwnerId, c.LeadId, c.ContactId, c.AccountId, c.OpportunityId,
                    c.LastMessageAt, c.LastMessagePreview, c.FirstInboundAt, c.FirstResponseDueAt, c.FirstResponseAt, c.IsSlaBreached,
                    c.UnreadCount, c.CreatedAt, c.CaseId, c.OrderId, c.Subject);
            }).ToList();
        }

        private async System.Threading.Tasks.Task<IReadOnlyList<ConversationMessageView>> MessagesAsync(Guid conversationId, CancellationToken ct) =>
            (await _db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ConversationId == conversationId)
                .OrderBy(m => m.CreatedAt).ThenBy(m => m.Id).ToListAsync(ct))
            .Select(MessageView).ToList();

        private static ConversationMessageView MessageView(ConversationMessage m) =>
            new(m.Id, m.Direction.ToString(), m.Body, m.SenderHandle, m.SenderName, m.AuthorUserId, m.DeliveryStatus.ToString(),
                m.ErrorMessage, m.CreatedAt, m.SendAttempts, m.NextAttemptAt);

        private async System.Threading.Tasks.Task<bool> CanSeeRecordAsync(ConversationLinkType type, Guid id, CancellationToken ct)
        {
            var visible = await _visibility.GetAsync(ct);
            return type switch
            {
                ConversationLinkType.Account => await RecordVisibleAsync<CRM.Models.Account>(id, visible, a => a.ErpId != null, ct),
                ConversationLinkType.Contact => await RecordVisibleAsync<CRM.Models.Contact>(id, visible, c => c.ErpId != null, ct),
                ConversationLinkType.Lead => await RecordVisibleAsync<CRM.Models.Lead>(id, visible, null, ct),
                // Cases and orders have no owner visibility: every staff user of the workspace sees them.
                ConversationLinkType.Case => await _db.Set<CRM.Models.Case>().AnyAsync(x => x.Id == id, ct),
                ConversationLinkType.Order => await _db.Set<CRM.Models.Order>().AnyAsync(x => x.Id == id, ct),
                _ => await RecordVisibleAsync<CRM.Models.Opportunity>(id, visible, null, ct),
            };
        }

        private System.Threading.Tasks.Task<bool> RecordVisibleAsync<T>(Guid id, VisibleOwners visible, Expression<Func<T, bool>>? alsoVisible,
            CancellationToken ct) where T : Aggregate<Guid>, IHasOwner =>
            _db.Set<T>().VisibleTo(visible, x => x.OwnerId, alsoVisible).AnyAsync(x => x.Id == id, ct);

        private static void SetLink(Conversation c, ConversationLinkType type, Guid? recordId)
        {
            switch (type)
            {
                case ConversationLinkType.Lead: c.LeadId = recordId; break;
                case ConversationLinkType.Contact: c.ContactId = recordId; break;
                case ConversationLinkType.Account: c.AccountId = recordId; break;
                case ConversationLinkType.Case: c.CaseId = recordId; break;
                case ConversationLinkType.Order: c.OrderId = recordId; break;
                default: c.OpportunityId = recordId; break;
            }
        }

        private static bool InTeam(VisibleOwners visible, string userId) => visible.UserIds.Contains(userId, StringComparer.OrdinalIgnoreCase);

        private static string? Pick(string? given, string? fallback) =>
            !string.IsNullOrWhiteSpace(given) ? given.Trim() : string.IsNullOrWhiteSpace(fallback) ? null : fallback.Trim();

        private static IResult NotFound(Guid id) =>
            Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: $"No conversation {id}.");

        private static IResult Forbidden(string detail) =>
            Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "NotYourTeam", detail: detail);

        private static IResult Invalid(string field, string message) =>
            Results.BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]> { [field] = new[] { message } }));
    }
}
