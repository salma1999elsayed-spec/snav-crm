using System.Collections.Concurrent;
using CRM.Conversations.Email;

namespace CRM.Conversations
{
    /// <summary>What happened on one Meta product's callback since the API started (never a token, a body or a signature).</summary>
    public sealed record MetaCallbackActivityView(DateTime? LastVerificationAt, bool? LastVerificationOk, DateTime? LastDeliveryAt,
        string? LastDeliveryResult, int Deliveries, int Refused, DateTime? LastRefusedAt, string? LastRefusedReason,
        string? LastUnroutedAccountId, DateTime? LastUnroutedAt);

    /// <summary>The last time a channel's mailbox was read.</summary>
    public sealed record EmailPollView(DateTime At, int Read, int Stored, string? Error);

    /// <summary>
    /// The live-setup signals for connecting real channels (Settings › Channels › Live setup): per Meta product, whether
    /// Meta verified the callback, the last signed delivery and how it was routed, refusals (signature, payload), and
    /// the last account id Meta sent that no connected channel has (the usual first-test mistake); per Email channel,
    /// the last IMAP read. In memory, per API instance, since it started: a restart clears it.
    /// </summary>
    public sealed class LiveChannelActivity
    {
        private sealed class Meta
        {
            public DateTime? LastVerificationAt;
            public bool? LastVerificationOk;
            public DateTime? LastDeliveryAt;
            public string? LastDeliveryResult;
            public int Deliveries;
            public int Refused;
            public DateTime? LastRefusedAt;
            public string? LastRefusedReason;
            public string? LastUnroutedAccountId;
            public DateTime? LastUnroutedAt;
        }

        private readonly ConcurrentDictionary<string, Meta> _meta = new(StringComparer.OrdinalIgnoreCase);
        private readonly ConcurrentDictionary<Guid, EmailPollView> _polls = new();

        private Meta For(string product) => _meta.GetOrAdd(product, _ => new Meta());

        public void Verification(string product, bool ok)
        {
            var m = For(product);
            lock (m) { m.LastVerificationAt = DateTime.UtcNow; m.LastVerificationOk = ok; }
        }

        /// <summary>A delivery refused before it was read (signature, payload); the reason is the problem title.</summary>
        public void Refused(string product, string reason)
        {
            var m = For(product);
            lock (m) { m.Refused++; m.LastRefusedAt = DateTime.UtcNow; m.LastRefusedReason = reason; }
        }

        public void Delivered(string product, int recorded, int duplicates, int unrouted, int ignored, string? lastUnroutedAccountId)
        {
            var m = For(product);
            lock (m)
            {
                m.Deliveries++;
                m.LastDeliveryAt = DateTime.UtcNow;
                m.LastDeliveryResult = $"{recorded} recorded, {duplicates} duplicate, {unrouted} unrouted, {ignored} ignored";
                if (lastUnroutedAccountId is not null)
                {
                    m.LastUnroutedAccountId = lastUnroutedAccountId;
                    m.LastUnroutedAt = DateTime.UtcNow;
                }
            }
        }

        public MetaCallbackActivityView MetaView(string product)
        {
            var m = For(product);
            lock (m)
            {
                return new MetaCallbackActivityView(m.LastVerificationAt, m.LastVerificationOk, m.LastDeliveryAt, m.LastDeliveryResult, m.Deliveries,
                    m.Refused, m.LastRefusedAt, m.LastRefusedReason, m.LastUnroutedAccountId, m.LastUnroutedAt);
            }
        }

        public void EmailPolled(EmailPollResult result) =>
            _polls[result.ChannelAccountId] = new EmailPollView(DateTime.UtcNow, result.Read, result.Stored, result.Error);

        public EmailPollView? LastPoll(Guid channelAccountId) => _polls.TryGetValue(channelAccountId, out var view) ? view : null;
    }
}
