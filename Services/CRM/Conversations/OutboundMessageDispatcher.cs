using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Conversations
{
    /// <summary>
    /// Sends outbound conversation messages (replies) through their channel's <see cref="IChannelProvider"/>, in the
    /// current tenant. A reply is dispatched once right after it is saved, then by the minutely sweep
    /// (<see cref="RetryDueAsync"/>): the ConversationMessage rows are the queue.
    /// <list type="bullet">
    /// <item>Sent: the provider's message id is kept;</item>
    /// <item>Failed with <see cref="ConversationMessage.NextAttemptAt"/> set: retried after 1, 2, 4, 8 minutes, until
    /// <see cref="MaxSendAttempts"/>;</item>
    /// <item>Failed with no next attempt: for good (attempts used up, a provider that says retrying will not help, or
    /// no provider for the channel type).</item>
    /// </list>
    /// Each attempt first claims the message (attempts + 1 and a short lease, only if nobody else did), so the
    /// immediate dispatch and the sweep never send it twice. The error kept is cleaned up (one line, without the
    /// message text, at most 1000 characters); message text is never logged.
    /// </summary>
    public sealed class OutboundMessageDispatcher
    {
        public const int MaxSendAttempts = 5;
        public const int SweepBatchSize = 100;
        /// <summary>A new reply is left to its immediate dispatch for this long before the sweep may take it.</summary>
        public static readonly TimeSpan DispatchGrace = TimeSpan.FromMinutes(1);
        /// <summary>How long a claimed message is left to the run that claimed it.</summary>
        public static readonly TimeSpan ClaimLease = TimeSpan.FromMinutes(2);

        private readonly ApplicationDbContext _db;
        private readonly ChannelProviderRegistry _providers;
        private readonly ILogger<OutboundMessageDispatcher> _logger;
        private readonly CRM.Realtime.ICrmRealtime _realtime;

        public OutboundMessageDispatcher(ApplicationDbContext db, ChannelProviderRegistry providers, ILogger<OutboundMessageDispatcher> logger,
            CRM.Realtime.ICrmRealtime realtime)
        {
            _db = db;
            _providers = providers;
            _logger = logger;
            _realtime = realtime;
        }

        /// <summary>The wait before attempt <paramref name="attempt"/> + 1: 1, 2, 4, 8 minutes.</summary>
        public static TimeSpan Backoff(int attempt) => TimeSpan.FromMinutes(Math.Pow(2, Math.Max(0, attempt - 1)));

        /// <summary>
        /// Tries to send one outbound message; its status afterwards, or null when there is nothing to do here (no such
        /// outbound message, another run has claimed it, or its next attempt is not due).
        /// </summary>
        public async System.Threading.Tasks.Task<MessageDeliveryStatus?> DispatchAsync(Guid messageId, CancellationToken ct)
        {
            var messages = _db.Set<ConversationMessage>();
            var message = await messages.AsNoTracking().FirstOrDefaultAsync(m => m.Id == messageId && m.Direction == MessageDirection.Outbound, ct);
            if (message is null) return null;
            if (message.DeliveryStatus is not (MessageDeliveryStatus.Queued or MessageDeliveryStatus.Failed)
                || message.SendAttempts >= MaxSendAttempts)
            {
                return message.DeliveryStatus;
            }

            // Claim it: a new reply never tried, or one whose next attempt is due (a lease running out counts: the run
            // that had it stopped) — and only if nobody has claimed it since it was read.
            var now = DateTime.UtcNow;
            var lease = now + ClaimLease;
            var claimed = await messages
                .Where(m => m.Id == messageId && m.DeliveryStatus == message.DeliveryStatus && m.SendAttempts == message.SendAttempts
                            && ((m.DeliveryStatus == MessageDeliveryStatus.Queued && m.SendAttempts == 0)
                                || (m.NextAttemptAt != null && m.NextAttemptAt <= now)))
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.SendAttempts, m => m.SendAttempts + 1).SetProperty(m => m.NextAttemptAt, lease), ct);
            if (claimed == 0) return null;
            var attempt = message.SendAttempts + 1;

            var conversation = await _db.Set<Conversation>().AsNoTracking().FirstAsync(c => c.Id == message.ConversationId, ct);
            var account = await _db.Set<ChannelAccount>().AsNoTracking().FirstAsync(a => a.Id == message.ChannelAccountId, ct);
            ChannelSendResult result;
            if (_providers.For(account.ChannelType) is not { } provider)
            {
                result = new ChannelSendResult(false, null, $"No {account.ChannelType} provider is available yet.", Retryable: false);
            }
            else
            {
                try
                {
                    result = await provider.SendAsync(account, conversation, message with { SendAttempts = attempt }, ct);
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    result = new ChannelSendResult(false, null, ex.GetBaseException().Message);
                }
            }

            var stored = await messages.FirstAsync(m => m.Id == messageId, ct);
            if (result.Sent)
            {
                stored.DeliveryStatus = MessageDeliveryStatus.Sent;
                stored.ExternalMessageId = string.IsNullOrWhiteSpace(result.ExternalMessageId) ? null : Clip(result.ExternalMessageId.Trim(), 200);
                stored.ErrorMessage = null;
                stored.NextAttemptAt = null;
            }
            else
            {
                stored.DeliveryStatus = MessageDeliveryStatus.Failed;
                stored.ErrorMessage = SafeError(result.Error, message.Body);
                stored.NextAttemptAt = result.Retryable && attempt < MaxSendAttempts ? now + Backoff(attempt) : null;
            }
            await _db.SaveChangesAsync(ct);
            await _realtime.MessageStatusChangedAsync(message.TenantId, message.ConversationId, messageId, stored.DeliveryStatus);

            if (result.Sent)
            {
                _logger.LogInformation("Message {MessageId} sent on {ChannelType} (attempt {Attempt})", messageId, account.ChannelType, attempt);
            }
            else
            {
                _logger.LogWarning("Message {MessageId} not sent on {ChannelType} (attempt {Attempt}, {Next}): {Error}", messageId,
                    account.ChannelType, attempt, stored.NextAttemptAt is null ? "not retried" : "retried", stored.ErrorMessage);
            }
            return stored.DeliveryStatus;
        }

        /// <summary>
        /// The current tenant's outbound messages due for a (re)try: Queued or Failed, next attempt reached, attempts
        /// left; oldest first, at most <see cref="SweepBatchSize"/>. Returns how many it tried.
        /// </summary>
        public async System.Threading.Tasks.Task<int> RetryDueAsync(CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            var ids = await _db.Set<ConversationMessage>().AsNoTracking()
                .Where(m => m.Direction == MessageDirection.Outbound
                            && (m.DeliveryStatus == MessageDeliveryStatus.Queued || m.DeliveryStatus == MessageDeliveryStatus.Failed)
                            && m.NextAttemptAt != null && m.NextAttemptAt <= now && m.SendAttempts < MaxSendAttempts)
                .OrderBy(m => m.NextAttemptAt)
                .Select(m => m.Id)
                .Take(SweepBatchSize)
                .ToListAsync(ct);
            foreach (var id in ids)
            {
                await DispatchAsync(id, ct);
                _db.ChangeTracker.Clear();
            }
            return ids.Count;
        }

        /// <summary>A provider's error as kept: one line, the message text taken out, at most 1000 characters.</summary>
        public static string SafeError(string? error, string body)
        {
            var text = string.IsNullOrWhiteSpace(error) ? "The provider did not say why." : error;
            if (body.Trim().Length >= 4) text = text.Replace(body.Trim(), "[message]", StringComparison.Ordinal);
            text = string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            return Clip(new string(text.Where(c => !char.IsControl(c)).ToArray()), ConversationMessage.ErrorMaxLength);
        }

        private static string Clip(string text, int max) => text.Length <= max ? text : text[..max];
    }
}
