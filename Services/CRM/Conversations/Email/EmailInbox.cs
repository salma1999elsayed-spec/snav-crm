using System.Net.Sockets;
using System.Text.Json;
using MailKit;
using MailKit.Net.Imap;
using MailKit.Search;
using MailKit.Security;
using Microsoft.EntityFrameworkCore;
using MimeKit;

namespace CRM.Conversations.Email
{
    /// <summary>One new e-mail read from a mailbox, as the inbound e-mail format (the email webhook's JSON).</summary>
    public sealed record FetchedEmail(string Payload, string MessageId);

    /// <summary>How incoming e-mail is read from a mailbox (IMAP in production; replaced in tests).</summary>
    public interface IEmailInbox
    {
        /// <summary>Null when it can sign in and open the folder, else why not (never the password).</summary>
        System.Threading.Tasks.Task<string?> CheckAsync(EmailImapSettings imap, CancellationToken ct);

        /// <summary>
        /// Reads the folder's unread e-mail delivered since <paramref name="since"/> (UTC), oldest first, at most
        /// <paramref name="max"/>, and hands each to <paramref name="handle"/>: one it returns true for is marked read;
        /// the others stay unread, to be read again next time. Returns how many it handed over.
        /// </summary>
        System.Threading.Tasks.Task<int> PollAsync(EmailImapSettings imap, string mailbox, DateTime since, int max,
            Func<FetchedEmail, System.Threading.Tasks.Task<bool>> handle, CancellationToken ct);
    }

    /// <summary>IMAP with MailKit. Bodies are fetched with BODY.PEEK, so only a stored e-mail is marked read.</summary>
    public sealed class ImapEmailInbox : IEmailInbox
    {
        public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

        public async System.Threading.Tasks.Task<string?> CheckAsync(EmailImapSettings imap, CancellationToken ct)
        {
            try
            {
                using var client = await ConnectAsync(imap, ct);
                var folder = await FolderAsync(client, imap, ct);
                await folder.OpenAsync(FolderAccess.ReadOnly, ct);
                await client.DisconnectAsync(true, ct);
                return null;
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                return Describe(imap, ex);
            }
        }

        public async System.Threading.Tasks.Task<int> PollAsync(EmailImapSettings imap, string mailbox, DateTime since, int max,
            Func<FetchedEmail, System.Threading.Tasks.Task<bool>> handle, CancellationToken ct)
        {
            ImapClient client;
            try
            {
                client = await ConnectAsync(imap, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                throw new EmailTransportException(Describe(imap, ex), retryable: true, ex);
            }
            using (client)
            {
                var folder = await FolderAsync(client, imap, ct);
                await folder.OpenAsync(FolderAccess.ReadWrite, ct);
                // SINCE is by day: the exact time is checked on each message below.
                var uids = await folder.SearchAsync(SearchQuery.NotSeen.And(SearchQuery.DeliveredAfter(since.Date.AddDays(-1))), ct);
                var handed = 0;
                foreach (var uid in uids.OrderBy(u => u.Id).Take(max))
                {
                    var message = await folder.GetMessageAsync(uid, ct);
                    if (message.Date != DateTimeOffset.MinValue && message.Date.UtcDateTime < since) continue; // older than the window
                    var fetched = ToInbound(message, mailbox, $"<imap.{folder.UidValidity}.{uid.Id}@{Domain(mailbox)}>");
                    handed++;
                    if (await handle(fetched))
                    {
                        await folder.AddFlagsAsync(uid, MessageFlags.Seen, silent: true, ct);
                    }
                }
                await client.DisconnectAsync(true, ct);
                return handed;
            }
        }

        /// <summary>The e-mail in the inbound format (EmailChannelProvider.ParseInbound): its headers keep the thread.</summary>
        public static FetchedEmail ToInbound(MimeMessage message, string mailbox, string fallbackMessageId)
        {
            var messageId = string.IsNullOrWhiteSpace(message.MessageId) ? fallbackMessageId : $"<{message.MessageId.Trim('<', '>')}>";
            var from = message.From.Mailboxes.FirstOrDefault();
            var payload = JsonSerializer.Serialize(new
            {
                recipient = mailbox,
                messageId,
                from = new { address = from?.Address ?? string.Empty, name = string.IsNullOrWhiteSpace(from?.Name) ? null : from!.Name },
                to = message.To.Mailboxes.Select(m => m.Address).ToArray(),
                subject = message.Subject,
                text = message.TextBody,
                html = message.TextBody is null ? message.HtmlBody : null,
                inReplyTo = string.IsNullOrWhiteSpace(message.InReplyTo) ? null : $"<{message.InReplyTo.Trim('<', '>')}>",
                references = message.References.Select(r => $"<{r.Trim('<', '>')}>").ToArray(),
                date = message.Date == DateTimeOffset.MinValue ? null : message.Date.UtcDateTime.ToString("O"),
            });
            return new FetchedEmail(payload, messageId);
        }

        private static async System.Threading.Tasks.Task<ImapClient> ConnectAsync(EmailImapSettings imap, CancellationToken ct)
        {
            var client = new ImapClient { Timeout = (int)Timeout.TotalMilliseconds };
            try
            {
                var options = imap.Security switch
                {
                    ImapSecurity.StartTls => SecureSocketOptions.StartTls,
                    ImapSecurity.None => SecureSocketOptions.None,
                    _ => SecureSocketOptions.SslOnConnect,
                };
                await client.ConnectAsync(imap.Host, imap.Port, options, ct);
                await client.AuthenticateAsync(imap.Username, imap.Password, ct);
                return client;
            }
            catch
            {
                client.Dispose();
                throw;
            }
        }

        private static async System.Threading.Tasks.Task<IMailFolder> FolderAsync(ImapClient client, EmailImapSettings imap, CancellationToken ct) =>
            string.Equals(imap.Folder, EmailImapSettings.DefaultFolder, StringComparison.OrdinalIgnoreCase)
                ? client.Inbox
                : await client.GetFolderAsync(imap.Folder, ct);

        /// <summary>Why it failed, in words (no password, no server text that could echo one).</summary>
        private static string Describe(EmailImapSettings imap, Exception ex) => ex switch
        {
            AuthenticationException => $"IMAP {imap.Host} refused the sign-in for {imap.Username} (for Gmail or Outlook.com use an app password).",
            FolderNotFoundException => $"IMAP folder \"{imap.Folder}\" was not found.",
            SslHandshakeException => $"IMAP {imap.Host}:{imap.Port}: the TLS handshake failed (check the port and security).",
            SocketException socket => $"IMAP {imap.Host}:{imap.Port} cannot be reached ({socket.SocketErrorCode}).",
            ImapProtocolException or IOException => $"IMAP {imap.Host}:{imap.Port} closed the connection (check the port and security).",
            TimeoutException or OperationCanceledException => $"IMAP {imap.Host}:{imap.Port} did not answer in time.",
            _ => $"IMAP {imap.Host}:{imap.Port} failed ({ex.GetType().Name}).",
        };

        private static string Domain(string mailbox) => mailbox[(mailbox.IndexOf('@') + 1)..];
    }

    /// <summary>The result of reading one mailbox.</summary>
    public sealed record EmailPollResult(Guid ChannelAccountId, int Read, int Stored, string? Error);

    /// <summary>
    /// Reads new e-mail from the mailboxes of the current tenant's Email channels that have IMAP settings and are
    /// Connected (Hangfire <c>poll-email-inboxes</c>, every minute; "Check inbox now" in channel settings). Each unread
    /// e-mail delivered since the later of the channel's creation and <see cref="Lookback"/> ago goes through the same
    /// parsing as the inbound webhook (threading by In-Reply-To / References, our own mail skipped) and is stored as an
    /// inbound message (dedupe by Message-ID); it is marked read once stored, or once it is known it never can be.
    /// </summary>
    public sealed class EmailInboxPoller
    {
        public static readonly TimeSpan Lookback = TimeSpan.FromDays(2);
        public const int MaxPerPoll = 50;

        private readonly CRM.Data.ApplicationDbContext _db;
        private readonly IEmailInbox _inbox;
        private readonly ChannelProviderRegistry _providers;
        private readonly ChannelDeliveryProcessor _processor;
        private readonly LiveChannelActivity _activity;
        private readonly Microsoft.AspNetCore.DataProtection.IDataProtectionProvider _protection;
        private readonly ILogger<EmailInboxPoller> _logger;

        public EmailInboxPoller(CRM.Data.ApplicationDbContext db, IEmailInbox inbox, ChannelProviderRegistry providers, ChannelDeliveryProcessor processor,
            LiveChannelActivity activity, Microsoft.AspNetCore.DataProtection.IDataProtectionProvider protection, ILogger<EmailInboxPoller> logger)
        {
            _db = db;
            _inbox = inbox;
            _providers = providers;
            _processor = processor;
            _activity = activity;
            _protection = protection;
            _logger = logger;
        }

        /// <summary>Every Connected Email channel of the current tenant with IMAP settings.</summary>
        public async System.Threading.Tasks.Task<IReadOnlyList<EmailPollResult>> PollAllAsync(CancellationToken ct)
        {
            var accounts = await _db.Set<ChannelAccount>()
                .Where(a => a.ChannelType == ChannelType.Email && a.Status == ChannelAccountStatus.Connected && a.Credentials != null)
                .ToListAsync(ct);
            var results = new List<EmailPollResult>();
            foreach (var account in accounts)
            {
                if (ImapOf(account) is null) continue;
                results.Add(await PollAsync(account, ct));
            }
            return results;
        }

        /// <summary>One channel's mailbox; the error (no IMAP settings, sign-in refused…) is in the result, never thrown.</summary>
        public async System.Threading.Tasks.Task<EmailPollResult> PollAsync(ChannelAccount account, CancellationToken ct)
        {
            var mailbox = EmailChannelProvider.NormalizeAddress(account.ExternalAccountId);
            var imap = ImapOf(account);
            if (mailbox is null || imap is null)
            {
                return Done(new EmailPollResult(account.Id, 0, 0, mailbox is null ? "Set the mailbox address first." : "This channel has no IMAP settings."));
            }
            var provider = _providers.For(ChannelType.Email)!;
            var since = DateTime.SpecifyKind(account.CreatedAt, DateTimeKind.Utc) > DateTime.UtcNow - Lookback
                ? DateTime.SpecifyKind(account.CreatedAt, DateTimeKind.Utc)
                : DateTime.UtcNow - Lookback;
            var stored = 0;
            try
            {
                var read = await _inbox.PollAsync(imap, mailbox, since, MaxPerPoll, async email =>
                {
                    InboundBatch batch;
                    try
                    {
                        batch = provider.ParseInbound(email.Payload);
                    }
                    catch (ChannelPayloadException ex)
                    {
                        // It will never read differently: marked read so it is not read again every minute.
                        _logger.LogWarning("Email channel {ChannelAccountId}: e-mail {MessageId} skipped: {Reason}", account.Id, email.MessageId, ex.Message);
                        return true;
                    }
                    stored += await _processor.AddInboundAsync(account, batch.Messages, ct);
                    return true;
                }, ct);
                if (read > 0)
                {
                    _logger.LogInformation("Email channel {ChannelAccountId}: {Read} e-mail read, {Stored} stored", account.Id, read, stored);
                }
                return Done(new EmailPollResult(account.Id, read, stored, null));
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                var error = ex is EmailTransportException known ? known.Message : $"Reading the mailbox failed ({ex.GetType().Name}).";
                _logger.LogWarning("Email channel {ChannelAccountId}: {Error}", account.Id, error);
                return Done(new EmailPollResult(account.Id, 0, stored, error));
            }
        }

        private EmailPollResult Done(EmailPollResult result)
        {
            _activity.EmailPolled(result);
            return result;
        }

        private EmailImapSettings? ImapOf(ChannelAccount account)
        {
            try
            {
                var plain = ChannelCredentials.Unprotect(_protection, account.Credentials);
                return EmailSmtpSettings.Parse(plain).Settings?.Imap;
            }
            catch (System.Security.Cryptography.CryptographicException)
            {
                return null;
            }
        }
    }
}
