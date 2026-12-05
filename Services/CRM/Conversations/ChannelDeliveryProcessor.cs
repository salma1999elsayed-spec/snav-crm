using CRM.Data;
using CRM.Webhooks;
using Microsoft.EntityFrameworkCore;

namespace CRM.Conversations
{
    /// <summary>
    /// Turns a channel webhook delivery (CRM.WebhookDelivery, already verified and recorded) into conversations and
    /// messages of the ChannelAccount linked to its endpoint. Runs in the delivery's tenant: once when it is received,
    /// then from the retry sweep (<see cref="RetryPendingAsync"/>). Everything of one delivery is saved together, with
    /// its new status:
    /// <list type="bullet">
    /// <item>Processed: done (a message seen before, by its provider id, is skipped: processing twice changes nothing);</item>
    /// <item>Rejected: nothing to retry: no channel account linked to the endpoint, a payload that cannot be read, or
    /// one for another account than the linked one;</item>
    /// <item>Failed: anything else (the database, say); retried until <see cref="MaxAttempts"/>.</item>
    /// </list>
    /// </summary>
    public sealed class ChannelDeliveryProcessor
    {
        public const int MaxAttempts = 5;
        /// <summary>A delivery still Received this long after it arrived was not processed on receipt: the sweep takes it.</summary>
        public static readonly TimeSpan ReceivedGrace = TimeSpan.FromMinutes(1);
        public const int SweepBatchSize = 100;
        /// <summary>Phone handles are matched by their digits; fewer than this many is too little to link on.</summary>
        public const int MinPhoneDigits = 7;

        private readonly ApplicationDbContext _db;
        private readonly ChannelProviderRegistry _providers;
        private readonly ILogger<ChannelDeliveryProcessor> _logger;
        private readonly CRM.Realtime.ICrmRealtime _realtime;
        private readonly CRM.Workflows.WorkflowRunner _workflows;
        /// <summary>What the current run added (for the real-time hints sent once it is saved).</summary>
        private readonly List<(Guid ConversationId, Guid MessageId)> _addedMessages = new();
        private readonly HashSet<Guid> _newConversations = new();

        public ChannelDeliveryProcessor(ApplicationDbContext db, ChannelProviderRegistry providers, ILogger<ChannelDeliveryProcessor> logger,
            CRM.Realtime.ICrmRealtime realtime, CRM.Workflows.WorkflowRunner workflows)
        {
            _db = db;
            _providers = providers;
            _logger = logger;
            _realtime = realtime;
            _workflows = workflows;
        }

        /// <summary>
        /// The InboundMessageReceived events of what was just saved: one per conversation, for its newest new message
        /// (a burst of messages in one delivery runs the rules once).
        /// </summary>
        private IReadOnlyList<CRM.Workflows.WorkflowEvent> WorkflowEvents(string tenantId) =>
            _addedMessages.GroupBy(m => m.ConversationId)
                .Select(g => CRM.Workflows.WorkflowEvent.InboundMessage(tenantId, g.Key, g.Last().MessageId, _newConversations.Contains(g.Key)))
                .ToList();

        /// <summary>Hints for what was just saved: new conversations, new inbound messages, and their conversations.</summary>
        private async System.Threading.Tasks.Task PublishAddedAsync(string tenantId)
        {
            foreach (var (conversationId, messageId) in _addedMessages)
            {
                await _realtime.MessageCreatedAsync(tenantId, conversationId, messageId, MessageDirection.Inbound);
            }
            foreach (var conversationId in _addedMessages.Select(m => m.ConversationId).Distinct())
            {
                await _realtime.ConversationUpdatedAsync(tenantId, conversationId,
                    _newConversations.Contains(conversationId) ? CRM.Realtime.ConversationReasons.Created : CRM.Realtime.ConversationReasons.Message);
            }
            _addedMessages.Clear();
            _newConversations.Clear();
        }

        /// <summary>Processes one delivery of the current tenant; returns its status afterwards.</summary>
        public async System.Threading.Tasks.Task<string> ProcessAsync(Guid deliveryId, CancellationToken ct)
        {
            var delivery = await _db.Set<WebhookDelivery>().FirstOrDefaultAsync(d => d.Id == deliveryId, ct);
            if (delivery is null)
            {
                return "NotFound";
            }
            if (delivery.Status is WebhookDeliveryStatus.Processed or WebhookDeliveryStatus.Rejected)
            {
                return delivery.Status;
            }

            _addedMessages.Clear();
            _newConversations.Clear();
            try
            {
                var rejection = await IngestAsync(delivery, ct);
                delivery.Attempts++;
                delivery.ProcessedAt = DateTime.UtcNow;
                delivery.Status = rejection is null ? WebhookDeliveryStatus.Processed : WebhookDeliveryStatus.Rejected;
                delivery.Error = Clip(rejection);
                await _db.SaveChangesAsync(ct);
                if (rejection is not null)
                {
                    _logger.LogWarning("Channel delivery {DeliveryId} rejected: {Reason}", deliveryId, rejection);
                }
                var events = WorkflowEvents(delivery.TenantId);
                await PublishAddedAsync(delivery.TenantId);
                await _workflows.RunAsync(events); // after the save; never fails the delivery
                return delivery.Status;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Channel delivery {DeliveryId} failed", deliveryId);
                _addedMessages.Clear();
                _newConversations.Clear();
                _db.ChangeTracker.Clear(); // drop the half-done conversation changes
                var failed = await _db.Set<WebhookDelivery>().FirstAsync(d => d.Id == deliveryId, ct);
                failed.Attempts++;
                failed.Status = WebhookDeliveryStatus.Failed;
                failed.Error = Clip(ex.GetBaseException().Message);
                await _db.SaveChangesAsync(ct);
                return failed.Status;
            }
        }

        /// <summary>
        /// The current tenant's channel deliveries to (re)try: Received ones older than <see cref="ReceivedGrace"/> and
        /// Failed ones with attempts left, oldest first, at most <see cref="SweepBatchSize"/>. Returns how many it ran.
        /// </summary>
        public async System.Threading.Tasks.Task<int> RetryPendingAsync(CancellationToken ct)
        {
            var providers = _providers.WebhookProviders;
            var receivedBefore = DateTime.UtcNow - ReceivedGrace;
            var ids = await _db.Set<WebhookDelivery>().AsNoTracking()
                .Where(d => providers.Contains(d.Provider)
                            && ((d.Status == WebhookDeliveryStatus.Received && d.ReceivedAt < receivedBefore)
                                || (d.Status == WebhookDeliveryStatus.Failed && d.Attempts < MaxAttempts)))
                .OrderBy(d => d.ReceivedAt)
                .Select(d => d.Id)
                .Take(SweepBatchSize)
                .ToListAsync(ct);
            foreach (var id in ids)
            {
                await ProcessAsync(id, ct);
                _db.ChangeTracker.Clear();
            }
            return ids.Count;
        }

        /// <summary>
        /// A sandbox test message (from channel settings, no webhook): stored as an inbound message would be, in the
        /// current tenant, and saved. Returns its conversation and message.
        /// </summary>
        public async System.Threading.Tasks.Task<(Guid ConversationId, Guid MessageId)> AddTestMessageAsync(ChannelAccount account,
            InboundMessage message, CancellationToken ct)
        {
            await AddInboundAsync(account, new[] { message }, ct);
            var stored = await _db.Set<ConversationMessage>().AsNoTracking()
                .Where(m => m.ChannelAccountId == account.Id && m.ExternalMessageId == message.ExternalMessageId)
                .Select(m => new { m.ConversationId, m.Id })
                .SingleAsync(ct);
            return (stored.ConversationId, stored.Id);
        }

        /// <summary>
        /// Messages read from the channel itself rather than a webhook delivery (a sandbox test message, e-mail read by
        /// IMAP): stored as an inbound delivery's are (threads, dedupe by provider id, auto-link, SLA), in the current
        /// tenant, saved, announced and passed to the workflows. Returns how many were new.
        /// </summary>
        public async System.Threading.Tasks.Task<int> AddInboundAsync(ChannelAccount account, IReadOnlyList<InboundMessage> messages, CancellationToken ct)
        {
            _addedMessages.Clear();
            _newConversations.Clear();
            if (messages.Count == 0) return 0;
            await AddMessagesAsync(account, messages, DateTime.UtcNow, ct);
            var added = _addedMessages.Count;
            await _db.SaveChangesAsync(ct);
            var events = WorkflowEvents(account.TenantId);
            await PublishAddedAsync(account.TenantId);
            await _workflows.RunAsync(events);
            return added;
        }

        /// <summary>Adds the delivery's conversations and messages (not saved); a reason to reject it, or null.</summary>
        private async System.Threading.Tasks.Task<string?> IngestAsync(WebhookDelivery delivery, CancellationToken ct)
        {
            var provider = _providers.ForWebhookProvider(delivery.Provider);
            if (provider is null)
            {
                return $"No channel provider for '{delivery.Provider}'.";
            }
            // A routed provider's delivery names its channel account directly (EndpointId is the account's id).
            var routed = provider is IRoutedChannelProvider;
            var account = routed
                ? await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.Id == delivery.EndpointId, ct)
                : await _db.Set<ChannelAccount>().FirstOrDefaultAsync(a => a.WebhookEndpointId == delivery.EndpointId, ct);
            if (account is null)
            {
                return routed
                    ? "The channel account this delivery was routed to no longer exists."
                    : "No channel account is linked to this webhook endpoint.";
            }
            if (account.ChannelType != provider.ChannelType)
            {
                return $"The linked channel account is {account.ChannelType}, not {provider.ChannelType}.";
            }
            if (string.IsNullOrWhiteSpace(account.ExternalAccountId))
            {
                return "The linked channel account has no ExternalAccountId to check deliveries against.";
            }

            InboundBatch batch;
            try
            {
                batch = provider.ParseInbound(delivery.Payload);
            }
            catch (ChannelPayloadException ex)
            {
                return $"PayloadInvalid: {ex.Message}";
            }
            if (!string.Equals(batch.AccountId, account.ExternalAccountId, StringComparison.Ordinal))
            {
                return $"AccountMismatch: the payload is for account '{Clip(batch.AccountId, 200)}', not the linked channel account's.";
            }

            await AddMessagesAsync(account, batch.Messages, delivery.ReceivedAt, ct);
            return null;
        }

        private async System.Threading.Tasks.Task AddMessagesAsync(ChannelAccount account, IReadOnlyList<InboundMessage> messages,
            DateTime receivedAt, CancellationToken ct)
        {
            if (messages.Count == 0) return;
            var now = DateTime.UtcNow;
            var ids = messages.Select(m => m.ExternalMessageId).Distinct().ToList();
            var seen = (await _db.Set<ConversationMessage>()
                    .Where(m => m.ChannelAccountId == account.Id && m.ExternalMessageId != null && ids.Contains(m.ExternalMessageId))
                    .Select(m => m.ExternalMessageId!)
                    .ToListAsync(ct))
                .ToHashSet(StringComparer.Ordinal);
            var threads = new Dictionary<string, Conversation>(StringComparer.Ordinal);

            foreach (var message in messages.OrderBy(m => m.SentAt ?? receivedAt))
            {
                if (!seen.Add(message.ExternalMessageId))
                {
                    continue; // stored before, or twice in this payload
                }

                if (!threads.TryGetValue(message.ThreadId, out var conversation))
                {
                    conversation = await _db.Set<Conversation>()
                                       .FirstOrDefaultAsync(c => c.ChannelAccountId == account.Id && c.ExternalThreadId == message.ThreadId, ct)
                                   ?? await RelatedConversationAsync(account, message, threads, ct);
                    if (conversation is null)
                    {
                        conversation = new Conversation
                        {
                            Id = Guid.NewGuid(),
                            ChannelAccountId = account.Id,
                            ExternalThreadId = message.ThreadId,
                            CustomerHandle = message.CustomerHandle,
                            CustomerDisplayName = message.CustomerName,
                            CustomerEmail = message.CustomerEmail,
                            Subject = message.Subject,
                            Status = ConversationStatus.Open,
                            CreatedBy = "0",
                        };
                        await AutoLinkAsync(conversation, ct);
                        _db.Add(conversation);
                        _newConversations.Add(conversation.Id);
                    }
                    threads[message.ThreadId] = conversation;
                }

                // When the customer wrote: the provider's time, never later than now. Also the message's CreatedAt, so a
                // conversation's messages are in the order they were written (a batch is saved at one moment).
                var at = message.SentAt is { } sent && sent < now ? sent : (receivedAt < now ? receivedAt : now);
                var messageId = Guid.NewGuid();
                _addedMessages.Add((conversation.Id, messageId));
                _db.Add(new ConversationMessage
                {
                    Id = messageId,
                    CreatedAt = at,
                    ConversationId = conversation.Id,
                    ChannelAccountId = account.Id,
                    Direction = MessageDirection.Inbound,
                    ExternalMessageId = message.ExternalMessageId,
                    Body = message.Body,
                    SenderHandle = message.CustomerHandle,
                    SenderName = message.CustomerName,
                    DeliveryStatus = MessageDeliveryStatus.Received,
                    CreatedBy = "0",
                });

                if (conversation.LastMessageAt is null || at >= conversation.LastMessageAt)
                {
                    conversation.LastMessageAt = at;
                    conversation.LastMessagePreview = Preview(message.Body);
                }
                if (conversation.LastInboundAt is null || at >= conversation.LastInboundAt)
                {
                    conversation.LastInboundAt = at; // WhatsApp's 24-hour reply window runs from here
                    conversation.LastInboundExternalId = message.ExternalMessageId; // an e-mail reply's In-Reply-To
                }
                conversation.Subject ??= message.Subject;
                conversation.UnreadCount++;
                conversation.CustomerDisplayName ??= message.CustomerName;
                if (conversation.CustomerEmail is null && message.CustomerEmail is not null)
                {
                    // First e-mail for this customer (a later Lead Gen form): link by it if nothing is linked yet.
                    conversation.CustomerEmail = message.CustomerEmail;
                    if (conversation.ContactId is null && conversation.LeadId is null && !_newConversations.Contains(conversation.Id))
                    {
                        await AutoLinkAsync(conversation, ct);
                    }
                }
                if (conversation.Status == ConversationStatus.Closed)
                {
                    conversation.Status = ConversationStatus.Open; // the customer wrote again
                }
                if (conversation.FirstInboundAt is null)
                {
                    conversation.FirstInboundAt = at;
                    conversation.FirstResponseDueAt = at.AddMinutes(account.FirstResponseSlaMinutes);
                }
            }
        }

        /// <summary>
        /// The conversation an answer belongs to when its own thread id is new (an e-mail client that threads by
        /// In-Reply-To only, or an answer to one of our replies): one in this run or stored whose thread is one of the
        /// related ids, else the conversation of a stored message (inbound or outbound) of this account with one of
        /// those ids. Only this account's (and so this workspace's) conversations.
        /// </summary>
        private async System.Threading.Tasks.Task<Conversation?> RelatedConversationAsync(ChannelAccount account, InboundMessage message,
            Dictionary<string, Conversation> threads, CancellationToken ct)
        {
            if (message.RelatedMessageIds is not { Count: > 0 } related) return null;
            if (related.Select(id => threads.GetValueOrDefault(id)).FirstOrDefault(c => c is not null) is { } inRun) return inRun;
            var ids = related.ToList();
            var byThread = await _db.Set<Conversation>()
                .Where(c => c.ChannelAccountId == account.Id && ids.Contains(c.ExternalThreadId))
                .OrderByDescending(c => c.LastMessageAt)
                .FirstOrDefaultAsync(ct);
            if (byThread is not null) return byThread;
            var conversationId = await _db.Set<ConversationMessage>()
                .Where(m => m.ChannelAccountId == account.Id && m.ExternalMessageId != null && ids.Contains(m.ExternalMessageId))
                .OrderByDescending(m => m.CreatedAt)
                .Select(m => (Guid?)m.ConversationId)
                .FirstOrDefaultAsync(ct);
            return conversationId is { } id ? await _db.Set<Conversation>().FirstOrDefaultAsync(c => c.Id == id, ct) : null;
        }

        /// <summary>
        /// Links a conversation to the one Contact, else the one unconverted Lead, whose e-mail (any case) is the customer's
        /// e-mail (<see cref="Conversation.CustomerEmail"/>, else an e-mail handle), or whose phone (by its digits: Phone or
        /// Mobile) is the customer's phone handle. Several matches link nothing.
        /// </summary>
        private async System.Threading.Tasks.Task AutoLinkAsync(Conversation conversation, CancellationToken ct)
        {
            var handle = conversation.CustomerHandle.Trim();
            var email = conversation.CustomerEmail?.Trim() ?? (handle.Contains('@') ? handle : null);
            List<Guid> contacts, leads;
            if (email is not null)
            {
                contacts = await _db.Set<CRM.Models.Contact>().Where(c => c.Email != null && c.Email.Trim() == email)
                    .Select(c => c.Id).Take(2).ToListAsync(ct);
                leads = await _db.Set<CRM.Models.Lead>().Where(l => !l.IsConverted && l.Email != null && l.Email.Trim() == email)
                    .Select(l => l.Id).Take(2).ToListAsync(ct);
            }
            else
            {
                if (!IsPhoneHandle(handle)) return;
                var digits = new string(handle.Where(char.IsAsciiDigit).ToArray());
                contacts = await _db.Set<CRM.Models.Contact>()
                    .Where(c => (c.Phone != null && c.Phone.Replace(" ", "").Replace("-", "").Replace("(", "").Replace(")", "").Replace(".", "").Replace("+", "") == digits)
                                || (c.Mobile != null && c.Mobile.Replace(" ", "").Replace("-", "").Replace("(", "").Replace(")", "").Replace(".", "").Replace("+", "") == digits))
                    .Select(c => c.Id).Take(2).ToListAsync(ct);
                leads = await _db.Set<CRM.Models.Lead>()
                    .Where(l => !l.IsConverted && l.Phone != null
                                && l.Phone.Replace(" ", "").Replace("-", "").Replace("(", "").Replace(")", "").Replace(".", "").Replace("+", "") == digits)
                    .Select(l => l.Id).Take(2).ToListAsync(ct);
            }

            if (contacts.Count == 1)
            {
                conversation.ContactId = contacts[0];
            }
            else if (contacts.Count == 0 && leads.Count == 1)
            {
                conversation.LeadId = leads[0];
            }
        }

        /// <summary>
        /// A handle that may be a phone number: not an e-mail, not a URN (LinkedIn's <c>urn:li:person:…</c>), with at
        /// least <see cref="MinPhoneDigits"/> digits.
        /// </summary>
        internal static bool IsPhoneHandle(string handle) =>
            !handle.Contains('@') && !handle.StartsWith("urn:", StringComparison.OrdinalIgnoreCase)
            && handle.Count(char.IsAsciiDigit) >= MinPhoneDigits;

        /// <summary>A message on one line, cut to <see cref="Conversation.PreviewMaxLength"/>.</summary>
        internal static string Preview(string body)
        {
            var flat = string.Join(' ', body.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            return flat.Length <= Conversation.PreviewMaxLength ? flat : flat[..(Conversation.PreviewMaxLength - 1)] + "…";
        }

        private static string? Clip(string? text, int max = WebhookDeliveryStatus.ErrorMaxLength) =>
            text is { Length: > 0 } && text.Length > max ? text[..max] : text;
    }
}
