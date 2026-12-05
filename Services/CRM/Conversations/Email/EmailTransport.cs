using System.Net;
using System.Net.Mail;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace CRM.Conversations.Email
{
    public enum EmailSecurity
    {
        /// <summary>STARTTLS on a plain connection (port 587 or 25). Required unless the server is a trusted local relay.</summary>
        StartTls,

        /// <summary>No TLS: only for a local or internal relay.</summary>
        None,
    }

    /// <summary>How the IMAP connection is secured.</summary>
    public enum ImapSecurity
    {
        /// <summary>TLS from the start (port 993): Gmail, Outlook.com, most providers.</summary>
        SslOnConnect,

        /// <summary>STARTTLS on a plain connection (port 143).</summary>
        StartTls,

        /// <summary>No TLS: only for a local test server.</summary>
        None,
    }

    /// <summary>
    /// The mailbox's incoming side, read by <see cref="EmailInboxPoller"/>: <c>"imap": { "host": "imap.gmail.com",
    /// "port": 993, "security": "SslOnConnect", "username": "…", "password": "…", "folder": "INBOX" }</c> inside the
    /// channel's credentials. Username and password are required (an app password for Gmail and Outlook.com).
    /// </summary>
    public sealed record EmailImapSettings(string Host, int Port, ImapSecurity Security, string Username, string Password, string Folder)
    {
        public const string DefaultFolder = "INBOX";

        public string Hint => $"IMAP {Username}@{Host}:{Port}";
    }

    /// <summary>
    /// An Email channel's SMTP server, kept as the channel's (encrypted) credentials, as JSON:
    /// <code>{ "host": "smtp.example.com", "port": 587, "security": "StartTls", "username": "…", "password": "…", "fromName": "Acme Support",
    ///   "imap": { "host": "imap.example.com", "port": 993, "security": "SslOnConnect", "username": "…", "password": "…", "folder": "INBOX" } }</code>
    /// Username and password are optional (a relay that needs no sign-in). Implicit TLS (port 465) is not supported by
    /// the transport: use 587 with StartTls. <c>imap</c> is optional: with it, new mail is read from the mailbox
    /// (<see cref="EmailInboxPoller"/>) instead of (or as well as) the inbound webhook.
    /// </summary>
    public sealed record EmailSmtpSettings(string Host, int Port, EmailSecurity Security, string? Username, string? Password, string? FromName)
    {
        public const int ImplicitTlsPort = 465;

        /// <summary>Where incoming mail is read from; null when the channel only receives through its webhook.</summary>
        public EmailImapSettings? Imap { get; init; }

        private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
        {
            Converters = { new JsonStringEnumConverter() },
        };

        private sealed record RawImap(string? Host, int? Port, string? Security, string? Username, string? Password, string? Folder);

        private sealed record Raw(string? Host, int? Port, string? Security, string? Username, string? Password, string? FromName, RawImap? Imap);

        private static (EmailImapSettings? Settings, string? Error) ParseImap(RawImap raw)
        {
            var host = raw.Host?.Trim() ?? string.Empty;
            if (host.Length is 0 or > 253 || Uri.CheckHostName(host) == UriHostNameType.Unknown)
                return (null, "IMAP host must be a host name or IP address.");
            var security = ImapSecurity.SslOnConnect;
            if (!string.IsNullOrWhiteSpace(raw.Security) && !Enum.TryParse(raw.Security.Trim(), ignoreCase: true, out security))
                return (null, "IMAP security must be SslOnConnect, StartTls or None.");
            var port = raw.Port ?? (security == ImapSecurity.SslOnConnect ? 993 : 143);
            if (port is < 1 or > 65535) return (null, "IMAP port must be between 1 and 65535.");
            var username = raw.Username?.Trim();
            if (string.IsNullOrEmpty(username) || string.IsNullOrEmpty(raw.Password)) return (null, "IMAP needs a username and a password.");
            var folder = string.IsNullOrWhiteSpace(raw.Folder) ? EmailImapSettings.DefaultFolder : raw.Folder.Trim();
            if (folder.Length > 200) return (null, "The IMAP folder name has at most 200 characters.");
            return (new EmailImapSettings(host, port, security, username, raw.Password, folder), null);
        }

        /// <summary>The settings, or why the text is not valid settings (shown to the admin; never contains the password).</summary>
        public static (EmailSmtpSettings? Settings, string? Error) Parse(string? text)
        {
            if (string.IsNullOrWhiteSpace(text)) return (null, "SMTP settings are required.");
            Raw? raw;
            try
            {
                raw = JsonSerializer.Deserialize<Raw>(text, Json);
            }
            catch (JsonException)
            {
                return (null, "SMTP settings must be JSON: { host, port, security, username, password, fromName, imap? }.");
            }
            var host = raw?.Host?.Trim() ?? string.Empty;
            if (host.Length is 0 or > 253 || Uri.CheckHostName(host) == UriHostNameType.Unknown)
                return (null, "SMTP host must be a host name or IP address.");
            var port = raw!.Port ?? 587;
            if (port is < 1 or > 65535) return (null, "SMTP port must be between 1 and 65535.");
            if (port == ImplicitTlsPort) return (null, "Port 465 (implicit TLS) is not supported: use 587 with StartTls.");
            EmailSecurity security = EmailSecurity.StartTls;
            if (!string.IsNullOrWhiteSpace(raw.Security) && !Enum.TryParse(raw.Security.Trim(), ignoreCase: true, out security))
                return (null, "SMTP security must be StartTls or None.");
            var username = string.IsNullOrWhiteSpace(raw.Username) ? null : raw.Username.Trim();
            if (username is not null && string.IsNullOrEmpty(raw.Password)) return (null, "An SMTP username needs a password.");
            var fromName = string.IsNullOrWhiteSpace(raw.FromName) ? null : raw.FromName.Trim();
            if (fromName is { Length: > 100 }) return (null, "The sender name has at most 100 characters.");
            EmailImapSettings? imap = null;
            if (raw.Imap is not null)
            {
                var (parsed, imapError) = ParseImap(raw.Imap);
                if (parsed is null) return (null, imapError);
                imap = parsed;
            }
            return (new EmailSmtpSettings(host, port, security, username, username is null ? null : raw.Password, fromName) { Imap = imap }, null);
        }

        /// <summary>What the admin sees instead of the settings: "user@host:587 (StartTls)", never the password.</summary>
        public string Hint => $"{(Username is null ? string.Empty : Username + "@")}{Host}:{Port} ({Security})"
                              + (Imap is null ? string.Empty : " · " + Imap.Hint);
    }

    /// <summary>One outgoing e-mail: plain text, with the thread headers that keep it in the customer's thread.</summary>
    public sealed record OutboundEmail(string From, string? FromName, string To, string Subject, string Body, string MessageId,
        string? InReplyTo, IReadOnlyList<string> References);

    /// <summary>A send or check that failed; <see cref="Retryable"/> when trying again later may help.</summary>
    public sealed class EmailTransportException : Exception
    {
        public EmailTransportException(string message, bool retryable, Exception? inner = null) : base(message, inner) => Retryable = retryable;

        public bool Retryable { get; }
    }

    /// <summary>How e-mail leaves MyCRM (SMTP in production; replaced in tests).</summary>
    public interface IEmailTransport
    {
        /// <summary>Sends it; <see cref="EmailTransportException"/> when the server refuses it or cannot be reached.</summary>
        System.Threading.Tasks.Task SendAsync(EmailSmtpSettings smtp, OutboundEmail email, CancellationToken ct);

        /// <summary>Null when the server answers as an SMTP server should (220), else why not.</summary>
        System.Threading.Tasks.Task<string?> CheckAsync(EmailSmtpSettings smtp, CancellationToken ct);
    }

    /// <summary>
    /// Which SMTP failures are worth retrying: 4xx replies (the server's "try again later"), time-outs and network
    /// errors are; 5xx replies (a refused recipient, mailbox, message or policy), failed sign-in and invalid addresses
    /// are not.
    /// </summary>
    public static class SmtpErrors
    {
        public static EmailTransportException Classify(Exception ex) => ex switch
        {
            EmailTransportException known => known,
            SmtpFailedRecipientsException { InnerExceptions.Length: > 0 } many => Classify(many.InnerExceptions[0]),
            SmtpException smtp when IsAuthentication(smtp) =>
                new EmailTransportException($"The SMTP server refused the sign-in ({(int)smtp.StatusCode}).", retryable: false, smtp),
            SmtpException { StatusCode: var code } smtp when (int)code is >= 400 and < 500 =>
                new EmailTransportException($"The SMTP server asked to try later ({(int)code}): {OneLine(smtp.Message)}", retryable: true, smtp),
            SmtpException { StatusCode: var code } smtp when (int)code >= 500 =>
                new EmailTransportException($"The SMTP server refused the message ({(int)code}): {OneLine(smtp.Message)}", retryable: false, smtp),
            SmtpException smtp when smtp.InnerException is IOException or SocketException or WebException =>
                new EmailTransportException("The SMTP server could not be reached.", retryable: true, smtp),
            SmtpException smtp => new EmailTransportException($"SMTP failed: {OneLine(smtp.Message)}", retryable: true, smtp),
            FormatException format => new EmailTransportException("An e-mail address is not valid.", retryable: false, format),
            TimeoutException or TaskCanceledException => new EmailTransportException("The SMTP server did not answer in time.", retryable: true, ex),
            IOException or SocketException => new EmailTransportException("The SMTP server could not be reached.", retryable: true, ex),
            _ => new EmailTransportException($"Sending failed: {OneLine(ex.Message)}", retryable: true, ex),
        };

        /// <summary>530/534/535: authentication required or failed.</summary>
        private static bool IsAuthentication(SmtpException smtp) => (int)smtp.StatusCode is 530 or 534 or 535;

        private static string OneLine(string text) => string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>SMTP with System.Net.Mail (STARTTLS or a plain local relay; no implicit TLS).</summary>
    public sealed class SmtpEmailTransport : IEmailTransport
    {
        public static readonly TimeSpan SendTimeout = TimeSpan.FromSeconds(30);
        public static readonly TimeSpan CheckTimeout = TimeSpan.FromSeconds(10);

        public async System.Threading.Tasks.Task SendAsync(EmailSmtpSettings smtp, OutboundEmail email, CancellationToken ct)
        {
            try
            {
                using var message = new MailMessage
                {
                    From = new MailAddress(email.From, email.FromName),
                    Subject = email.Subject,
                    Body = email.Body,
                    IsBodyHtml = false,
                    BodyEncoding = Encoding.UTF8,
                    SubjectEncoding = Encoding.UTF8,
                    BodyTransferEncoding = System.Net.Mime.TransferEncoding.QuotedPrintable, // readable, unlike base64
                };
                message.To.Add(new MailAddress(email.To));
                message.Headers.Add("Message-ID", email.MessageId);
                if (email.InReplyTo is not null) message.Headers.Add("In-Reply-To", email.InReplyTo);
                if (email.References.Count > 0) message.Headers.Add("References", string.Join(' ', email.References));
                message.Headers.Add("Auto-Submitted", "no");

                using var client = new SmtpClient(smtp.Host, smtp.Port)
                {
                    EnableSsl = smtp.Security == EmailSecurity.StartTls,
                    DeliveryMethod = SmtpDeliveryMethod.Network,
                    Timeout = (int)SendTimeout.TotalMilliseconds,
                    UseDefaultCredentials = false,
                    Credentials = smtp.Username is null ? null : new NetworkCredential(smtp.Username, smtp.Password),
                };
                await client.SendMailAsync(message, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                throw SmtpErrors.Classify(ex);
            }
        }

        /// <summary>Connects and reads the greeting (it must be 220), then says QUIT. Sign-in is checked by the first send.</summary>
        public async System.Threading.Tasks.Task<string?> CheckAsync(EmailSmtpSettings smtp, CancellationToken ct)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(CheckTimeout);
            try
            {
                using var tcp = new TcpClient();
                await tcp.ConnectAsync(smtp.Host, smtp.Port, timeout.Token);
                await using var stream = tcp.GetStream();
                using var reader = new StreamReader(stream, Encoding.ASCII, leaveOpen: true);
                string? line;
                do
                {
                    line = await reader.ReadLineAsync(timeout.Token);
                } while (line is { Length: >= 4 } && line[3] == '-'); // a multi-line greeting
                await stream.WriteAsync("QUIT\r\n"u8.ToArray(), timeout.Token);
                return line is not null && line.StartsWith("220", StringComparison.Ordinal)
                    ? null
                    : $"{smtp.Host}:{smtp.Port} did not greet as an SMTP server ({Clip(line ?? "no answer")}).";
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                return $"{smtp.Host}:{smtp.Port} did not answer in time.";
            }
            catch (SocketException ex)
            {
                return $"{smtp.Host}:{smtp.Port} cannot be reached ({ex.SocketErrorCode}).";
            }
            catch (IOException)
            {
                return $"{smtp.Host}:{smtp.Port} closed the connection.";
            }
        }

        private static string Clip(string text) => text.Length <= 120 ? text : text[..120];
    }
}
