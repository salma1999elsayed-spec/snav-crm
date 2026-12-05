using System.Net;
using System.Net.Sockets;
using System.Text;
using CRM.Conversations.Email;

namespace MyCrm.IntegrationTests;

/// <summary>
/// A minimal SMTP server on loopback for <see cref="SmtpEmailTransport"/>: no TLS, scripted replies (greeting, AUTH,
/// RCPT, DATA), and the DATA it received.
/// </summary>
public sealed class FakeSmtpServer : IDisposable
{
    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();
    private readonly List<string> _messages = new();
    private readonly List<string> _transcript = new();

    /// <summary>The commands the client sent (DATA content excluded).</summary>
    public IReadOnlyList<string> Transcript { get { lock (_transcript) return _transcript.ToList(); } }

    public string Greeting { get; set; } = "220 fake.smtp ESMTP ready";
    public bool AdvertiseAuth { get; set; }
    public string AuthReply { get; set; } = "235 2.7.0 Authentication successful";
    public string RcptReply { get; set; } = "250 2.1.5 OK";
    public string DataReply { get; set; } = "250 2.0.0 queued";

    public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

    public IReadOnlyList<string> Messages { get { lock (_messages) return _messages.ToList(); } }

    public FakeSmtpServer()
    {
        _listener.Start();
        _ = AcceptAsync();
    }

    private async Task AcceptAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await _listener.AcceptTcpClientAsync(_stop.Token); }
            catch { return; }
            _ = ServeAsync(client);
        }
    }

    private async Task ServeAsync(TcpClient client)
    {
        using (client)
        {
            try
            {
                var stream = client.GetStream();
                using var reader = new StreamReader(stream, Encoding.UTF8);
                var authenticated = false;
                await using var writer = new StreamWriter(stream, new UTF8Encoding(false)) { NewLine = "\r\n", AutoFlush = true };
                await writer.WriteLineAsync(Greeting);
                if (!Greeting.StartsWith("220")) return;
                while (await reader.ReadLineAsync() is { } line)
                {
                    lock (_transcript) _transcript.Add(line);
                    var verb = line.Split(' ')[0].ToUpperInvariant();
                    switch (verb)
                    {
                        case "EHLO":
                            await writer.WriteLineAsync(AdvertiseAuth ? "250-fake.smtp\r\n250-AUTH LOGIN PLAIN\r\n250 OK" : "250-fake.smtp\r\n250 OK");
                            break;
                        case "HELO": await writer.WriteLineAsync("250 fake.smtp"); break;
                        case "AUTH":
                            authenticated = AuthReply.StartsWith("235");
                            await writer.WriteLineAsync(AuthReply);
                            break;
                        // As real servers do: System.Net.Mail goes on after a refused AUTH, and MAIL is then refused.
                        case "MAIL": await writer.WriteLineAsync(AdvertiseAuth && !authenticated ? "530 5.7.0 Authentication required" : "250 2.1.0 OK"); break;
                        case "RCPT": await writer.WriteLineAsync(RcptReply); break;
                        case "DATA":
                            await writer.WriteLineAsync("354 End data with <CR><LF>.<CR><LF>");
                            var data = new StringBuilder();
                            while (await reader.ReadLineAsync() is { } dataLine && dataLine != ".") data.Append(dataLine).Append("\r\n");
                            lock (_messages) _messages.Add(data.ToString());
                            await writer.WriteLineAsync(DataReply);
                            break;
                        case "RSET": await writer.WriteLineAsync("250 OK"); break;
                        case "QUIT": await writer.WriteLineAsync("221 bye"); return;
                        default: await writer.WriteLineAsync("502 5.5.2 not implemented"); break;
                    }
                }
            }
            catch (IOException)
            {
            }
        }
    }

    public void Dispose()
    {
        _stop.Cancel();
        _listener.Stop();
    }
}

/// <summary>
/// Omnichannel step A9: the SMTP transport against a scripted server — the headers that thread a reply, and which
/// failures are retried (4xx, network) and which are not (5xx, failed sign-in).
/// </summary>
public sealed class SmtpTransportTests
{
    private static EmailSmtpSettings Smtp(int port, string? user = null) =>
        new("127.0.0.1", port, EmailSecurity.None, user, user is null ? null : "secret-password", "Acme Support");

    private static OutboundEmail Mail(string to = "jane@customer.test") => new("support@acme.test", "Acme Support", to,
        "Re: Order 1042", "Your order ships Thursday.", "<a1b2c3@acme.test>", "<CAF2@mail.customer.test>",
        new[] { "<CAF1@mail.customer.test>", "<CAF2@mail.customer.test>" });

    [Fact]
    public async Task A_reply_carries_its_thread_headers_from_the_mailbox()
    {
        using var server = new FakeSmtpServer();
        await new SmtpEmailTransport().SendAsync(Smtp(server.Port), Mail(), CancellationToken.None);

        var data = Assert.Single(server.Messages);
        Assert.Contains("Message-ID: <a1b2c3@acme.test>", data);
        Assert.Contains("In-Reply-To: <CAF2@mail.customer.test>", data);
        Assert.Contains("References: <CAF1@mail.customer.test> <CAF2@mail.customer.test>", data);
        Assert.Contains("Subject: Re: Order 1042", data);
        Assert.Contains("From: \"Acme Support\" <support@acme.test>", data);
        Assert.Contains("To: jane@customer.test", data);
        Assert.Contains("Your order ships Thursday.", data);
    }

    [Theory]
    [InlineData("rcpt", "550 5.1.1 No such user", false)]
    [InlineData("rcpt", "451 4.3.0 Try again later", true)]
    [InlineData("data", "554 5.7.1 Rejected as spam", false)]
    [InlineData("data", "452 4.3.1 Insufficient storage", true)]
    [InlineData("greeting", "421 4.3.2 Service shutting down", true)]
    [InlineData("auth", "535 5.7.8 Authentication credentials invalid", false)]
    public async Task Failures_are_classified_as_retryable_or_not(string stage, string reply, bool retryable)
    {
        using var server = new FakeSmtpServer();
        string? user = null;
        switch (stage)
        {
            case "rcpt": server.RcptReply = reply; break;
            case "data": server.DataReply = reply; break;
            case "greeting": server.Greeting = reply; break;
            case "auth": server.AdvertiseAuth = true; server.AuthReply = reply; user = "support@acme.test"; break;
        }

        var failure = await Assert.ThrowsAsync<EmailTransportException>(() =>
            new SmtpEmailTransport().SendAsync(Smtp(server.Port, user), Mail(), CancellationToken.None));
        Assert.Equal(retryable, failure.Retryable);
        Assert.DoesNotContain("secret-password", failure.Message);
        if (stage != "data") Assert.Empty(server.Messages); // refused before the message was sent
    }

    [Fact]
    public async Task No_server_is_retried_and_a_bad_address_is_not()
    {
        var closed = new TcpListener(IPAddress.Loopback, 0);
        closed.Start();
        var port = ((IPEndPoint)closed.LocalEndpoint).Port;
        closed.Stop();
        var unreachable = await Assert.ThrowsAsync<EmailTransportException>(() =>
            new SmtpEmailTransport().SendAsync(Smtp(port), Mail(), CancellationToken.None));
        Assert.True(unreachable.Retryable);

        using var server = new FakeSmtpServer();
        var invalid = await Assert.ThrowsAsync<EmailTransportException>(() =>
            new SmtpEmailTransport().SendAsync(Smtp(server.Port), Mail(to: "not an address"), CancellationToken.None));
        Assert.False(invalid.Retryable);
    }

    [Fact]
    public async Task Health_is_the_servers_220_greeting()
    {
        using var server = new FakeSmtpServer();
        var transport = new SmtpEmailTransport();
        Assert.Null(await transport.CheckAsync(Smtp(server.Port), CancellationToken.None));

        server.Greeting = "554 5.3.2 No service here";
        Assert.Contains("did not greet as an SMTP server (554", await transport.CheckAsync(Smtp(server.Port), CancellationToken.None));

        var closed = new TcpListener(IPAddress.Loopback, 0);
        closed.Start();
        var port = ((IPEndPoint)closed.LocalEndpoint).Port;
        closed.Stop();
        Assert.Contains("cannot be reached", await transport.CheckAsync(Smtp(port), CancellationToken.None));
    }

    [Fact]
    public void Settings_are_checked_and_shown_without_the_password()
    {
        var (settings, error) = EmailSmtpSettings.Parse("""{"host":"smtp.acme.test","port":587,"security":"starttls","username":"support@acme.test","password":"p@ss","fromName":"Acme"}""");
        Assert.Null(error);
        Assert.Equal("support@acme.test@smtp.acme.test:587 (StartTls)", settings!.Hint);
        Assert.Equal(587, EmailSmtpSettings.Parse("""{"host":"relay.local"}""").Settings!.Port);
        foreach (var (json, message) in new[]
                 {
                     ("not json", "must be JSON"),
                     ("""{"port":587}""", "host"),
                     ("""{"host":"smtp.acme.test","port":465}""", "465"),
                     ("""{"host":"smtp.acme.test","port":70000}""", "port"),
                     ("""{"host":"smtp.acme.test","security":"ssl"}""", "StartTls or None"),
                     ("""{"host":"smtp.acme.test","username":"u"}""", "password"),
                 })
        {
            Assert.Contains(message, EmailSmtpSettings.Parse(json).Error);
        }
    }
}
