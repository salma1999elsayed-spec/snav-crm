using System.Globalization;
using System.Net;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using CRM.Webhooks;
using Microsoft.AspNetCore.DataProtection;

namespace CRM.Conversations.Email
{
    /// <summary>
    /// E-mail: an Email channel account is a mailbox. Its ExternalAccountId is the mailbox address (lower case) and its
    /// credentials the outgoing SMTP server (<see cref="EmailSmtpSettings"/>).
    /// <list type="bullet">
    /// <item>Inbound: the mail service's inbound-parse hook posts each e-mail to the workspace's <c>email</c> webhook
    /// endpoint linked to the channel (MyCRM's generic HMAC signature), normalized as:
    /// <code>
    /// { "recipient": "support@acme.test",              // the envelope recipient: must be the channel's mailbox
    ///   "messageId": "&lt;CAF1@mail.customer.test&gt;",   // the message id: an e-mail delivered again is stored once
    ///   "from": { "address": "jane@customer.test", "name": "Jane" },   // or "Jane &lt;jane@customer.test&gt;"
    ///   "to": [ "support@acme.test" ], "subject": "Order 1042",
    ///   "text": "…", "html": "…",                       // text, else the HTML as plain text
    ///   "inReplyTo": "&lt;…&gt;", "references": [ "&lt;…&gt;" ] or "&lt;…&gt; &lt;…&gt;", "threadKey": "…", "date": "2026-11-28T10:00:00Z" }
    /// </code>
    /// The thread is the explicit threadKey, else the first reference (the thread's first e-mail), else In-Reply-To, else
    /// the e-mail itself; In-Reply-To and References also find the conversation of any earlier message (ours included).
    /// An e-mail from the mailbox itself is skipped (a loop).</item>
    /// <item>Outbound: a plain-text reply from the mailbox to the customer, "Re: subject", In-Reply-To the customer's
    /// latest e-mail and References the thread, with a new Message-ID (kept as the message's id, so the customer's
    /// answer finds the conversation). 5xx refusals, failed sign-in and invalid addresses are not retried; 4xx and
    /// network failures are.</item>
    /// <item>Inbound by IMAP (optional, the simplest for local testing with a real mailbox): an <c>imap</c> object in the
    /// credentials makes <see cref="EmailInboxPoller"/> read new mail from the mailbox every minute, through the same
    /// parsing as the webhook.</item>
    /// <item>Health: the SMTP server answers with its 220 greeting (sign-in is proven by the first send); with IMAP,
    /// signing in and opening the folder.</item>
    /// </list>
    /// </summary>
    public sealed class EmailChannelProvider : IChannelProvider
    {
        public const int MaxIdLength = 200;
        public const int MaxBodyLength = 50_000;
        public const int MaxSubjectLength = Conversation.SubjectMaxLength;
        public const string NoText = "[no text]";

        private static readonly Regex Scripts = new(@"<(script|style|head)\b[^>]*>.*?</\1\s*>", RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.CultureInvariant);
        private static readonly Regex LineBreaks = new(@"<\s*(br\s*/?|/p|/div|/li|/tr|/h[1-6]|/blockquote)\s*>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        private static readonly Regex Tags = new(@"<[^>]+>", RegexOptions.CultureInvariant);
        private static readonly Regex MessageIds = new(@"<[^<>\s]+>", RegexOptions.CultureInvariant);

        private readonly IEmailTransport _transport;
        private readonly IEmailInbox _inbox;
        private readonly IDataProtectionProvider _protection;

        public EmailChannelProvider(IEmailTransport transport, IEmailInbox inbox, IDataProtectionProvider protection)
        {
            _transport = transport;
            _inbox = inbox;
            _protection = protection;
        }

        public static void Register(IServiceCollection services)
        {
            services.AddSingleton<IEmailTransport, SmtpEmailTransport>();
            services.AddSingleton<IEmailInbox, ImapEmailInbox>();
            services.AddSingleton<IChannelProvider, EmailChannelProvider>();
        }

        public ChannelType ChannelType => ChannelType.Email;

        public string WebhookProvider => WebhookProviders.Email;

        public System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext request, CancellationToken ct) =>
            HmacWebhookVerification.VerifyAsync(request, ct);

        /// <summary>A mailbox address as stored and compared: trimmed, lower case; null when it is not one address.</summary>
        public static string? NormalizeAddress(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            var trimmed = value.Trim();
            if (trimmed.Length > 254 || !MailAddress.TryCreate(trimmed, out var address) || address.Address != trimmed) return null;
            return address.Address.ToLowerInvariant();
        }

        // ---- inbound ----

        public InboundBatch ParseInbound(string payload)
        {
            JsonDocument document;
            try
            {
                document = JsonDocument.Parse(payload);
            }
            catch (JsonException)
            {
                throw new ChannelPayloadException("The payload is not JSON.");
            }
            using (document)
            {
                var root = document.RootElement;
                if (root.ValueKind != JsonValueKind.Object) throw new ChannelPayloadException("The payload must be a JSON object.");
                var mailbox = NormalizeAddress(Text(root, "recipient"))
                              ?? throw new ChannelPayloadException("recipient must be the mailbox's e-mail address.");
                var messageId = MessageId(Text(root, "messageId")) ?? throw new ChannelPayloadException("messageId is required.");
                var (fromAddress, fromName) = From(root);

                var inReplyTo = MessageId(Text(root, "inReplyTo"));
                var references = References(root);
                var related = references.Concat(inReplyTo is null ? Array.Empty<string>() : new[] { inReplyTo }).Distinct(StringComparer.Ordinal).ToList();
                var threadKey = Text(root, "threadKey") is { } key ? Clip(key, MaxIdLength) : null;
                var threadId = threadKey ?? references.FirstOrDefault() ?? inReplyTo ?? messageId;

                if (fromAddress == mailbox)
                {
                    return new InboundBatch(mailbox, Array.Empty<InboundMessage>()); // our own mail coming back: not a customer's
                }
                var subject = Text(root, "subject") is { } s ? Clip(OneLine(s), MaxSubjectLength) : null;
                var body = Text(root, "text") is { } text ? CleanText(text) : Text(root, "html") is { } html ? HtmlToText(html) : string.Empty;
                return new InboundBatch(mailbox, new[]
                {
                    new InboundMessage(threadId, messageId, fromAddress, fromName, body.Length == 0 ? NoText : Clip(body, MaxBodyLength), Date(root),
                        subject, related),
                });
            }
        }

        /// <summary>HTML as readable plain text: no scripts or styles, line breaks kept, tags dropped, entities decoded.</summary>
        public static string HtmlToText(string html)
        {
            var text = Scripts.Replace(html, string.Empty);
            text = LineBreaks.Replace(text, "\n");
            text = Tags.Replace(text, string.Empty);
            return CleanText(WebUtility.HtmlDecode(text));
        }

        private static string CleanText(string text)
        {
            var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n')
                .Select(l => l.Replace(' ', ' ').TrimEnd());
            var collapsed = Regex.Replace(string.Join('\n', lines), @"\n{3,}", "\n\n");
            return collapsed.Trim();
        }

        private static (string Address, string? Name) From(JsonElement root)
        {
            if (!root.TryGetProperty("from", out var from)) throw new ChannelPayloadException("from is required.");
            string? address = null, name = null;
            if (from.ValueKind == JsonValueKind.Object)
            {
                address = NormalizeAddress(Text(from, "address"));
                name = Text(from, "name");
            }
            else if (from.ValueKind == JsonValueKind.String && MailAddress.TryCreate(from.GetString()!.Trim(), out var parsed))
            {
                address = NormalizeAddress(parsed.Address);
                name = string.IsNullOrWhiteSpace(parsed.DisplayName) ? null : parsed.DisplayName;
            }
            return address is null
                ? throw new ChannelPayloadException("from must be an e-mail address (\"Name <address>\" or { address, name }).")
                : (address, name is null ? null : Clip(OneLine(name), 200));
        }

        private static List<string> References(JsonElement root)
        {
            if (!root.TryGetProperty("references", out var value) || value.ValueKind == JsonValueKind.Null) return new();
            var raw = value.ValueKind switch
            {
                JsonValueKind.String => MessageIds.Matches(value.GetString()!).Select(m => m.Value),
                JsonValueKind.Array => value.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()!),
                _ => throw new ChannelPayloadException("references must be text or an array of message ids."),
            };
            return raw.Select(MessageId).OfType<string>().Distinct(StringComparer.Ordinal).ToList();
        }

        /// <summary>A message id as "&lt;id&gt;"; ids longer than <see cref="MaxIdLength"/> are refused.</summary>
        private static string? MessageId(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            var id = value.Trim();
            if (!id.StartsWith('<')) id = "<" + id.Trim('<', '>') + ">";
            if (id.Length > MaxIdLength) throw new ChannelPayloadException($"A message id has at most {MaxIdLength} characters.");
            return id.Any(char.IsWhiteSpace) ? throw new ChannelPayloadException("A message id has no spaces.") : id;
        }

        private static DateTime? Date(JsonElement root) =>
            Text(root, "date") is not { } date ? null
            : DateTimeOffset.TryParse(date, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed) ? parsed.UtcDateTime
            : throw new ChannelPayloadException("date must be an ISO 8601 date and time.");

        private static string? Text(JsonElement parent, string name) =>
            parent.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString())
                ? value.GetString()!.Trim()
                : null;

        private static string OneLine(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

        private static string Clip(string text, int max) => text.Length <= max ? text : text[..max];

        // ---- outbound ----

        public async System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation,
            ConversationMessage message, CancellationToken ct)
        {
            if (NormalizeAddress(account.ExternalAccountId) is not { } mailbox)
                return Failed("The Email channel has no valid mailbox address.");
            var (smtp, problem) = Settings(account);
            if (smtp is null) return Failed(problem!);
            if (NormalizeAddress(conversation.CustomerHandle) is not { } to)
                return Failed("The customer's handle is not an e-mail address.");

            var subject = string.IsNullOrWhiteSpace(conversation.Subject)
                ? $"Re: your message to {account.Name}"
                : conversation.Subject.StartsWith("re:", StringComparison.OrdinalIgnoreCase) ? conversation.Subject : "Re: " + conversation.Subject;
            var inReplyTo = conversation.LastInboundExternalId;
            var references = new[] { conversation.ExternalThreadId, inReplyTo }
                .Where(id => id is not null && id.StartsWith('<') && id.EndsWith('>'))
                .Distinct(StringComparer.Ordinal).Cast<string>().ToList();
            var messageId = $"<{Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant()}@{mailbox[(mailbox.IndexOf('@') + 1)..]}>";

            try
            {
                await _transport.SendAsync(smtp, new OutboundEmail(mailbox, smtp.FromName ?? account.Name, to, Clip(OneLine(subject), 998),
                    message.Body, messageId, inReplyTo, references), ct);
                return new ChannelSendResult(true, messageId, null);
            }
            catch (EmailTransportException ex)
            {
                return new ChannelSendResult(false, null, ex.Message, ex.Retryable);
            }
        }

        public async System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct)
        {
            if (NormalizeAddress(account.ExternalAccountId) is null)
                return new ChannelHealth(ChannelAccountStatus.Disconnected, "Set the mailbox address first.");
            var (smtp, problem) = Settings(account);
            if (smtp is null) return new ChannelHealth(ChannelAccountStatus.Disconnected, problem);
            if (await _transport.CheckAsync(smtp, ct) is { } error) return new ChannelHealth(ChannelAccountStatus.Error, error);
            // With IMAP settings: signing in and opening the folder proves the incoming side too.
            if (smtp.Imap is not null && await _inbox.CheckAsync(smtp.Imap, ct) is { } imapError)
                return new ChannelHealth(ChannelAccountStatus.Error, imapError);
            return new ChannelHealth(ChannelAccountStatus.Connected, null);
        }

        private (EmailSmtpSettings? Settings, string? Problem) Settings(ChannelAccount account)
        {
            if (account.Credentials is null) return (null, "Set the SMTP settings (credentials) first.");
            string? plain;
            try
            {
                plain = ChannelCredentials.Unprotect(_protection, account.Credentials);
            }
            catch (CryptographicException)
            {
                return (null, "The saved SMTP settings cannot be read; enter them again.");
            }
            var (settings, error) = EmailSmtpSettings.Parse(plain);
            return settings is null ? (null, $"The saved SMTP settings are not valid: {error}") : (settings, null);
        }

        private static ChannelSendResult Failed(string error) => new(false, null, error, Retryable: false);
    }
}
