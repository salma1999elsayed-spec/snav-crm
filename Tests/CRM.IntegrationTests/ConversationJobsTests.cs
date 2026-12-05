using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Conversations;
using CRM.Webhooks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Notification = CRM.Models.Notification;

namespace MyCrm.IntegrationTests;

/// <summary>
/// The sandbox provider with a send script per message (by its text): what to answer, how long to take, how many
/// calls. Everything else is the real sandbox's.
/// </summary>
public sealed class ScriptedSandboxProvider : IChannelProvider
{
    private readonly SandboxChannelProvider _sandbox = new();

    /// <summary>By message body: the answer for each call (the call number from 1). No entry: the sandbox's own send.</summary>
    public ConcurrentDictionary<string, Func<int, System.Threading.Tasks.Task<ChannelSendResult>>> Scripts { get; } = new();

    /// <summary>Send calls by message body.</summary>
    public ConcurrentDictionary<string, int> Calls { get; } = new();

    public ChannelType ChannelType => ChannelType.Sandbox;
    public string WebhookProvider => _sandbox.WebhookProvider;
    public System.Threading.Tasks.Task<WebhookVerification> VerifyWebhookAsync(WebhookRequestContext request, CancellationToken ct) => _sandbox.VerifyWebhookAsync(request, ct);
    public InboundBatch ParseInbound(string payload) => _sandbox.ParseInbound(payload);
    public System.Threading.Tasks.Task<ChannelHealth> CheckHealthAsync(ChannelAccount account, CancellationToken ct) => _sandbox.CheckHealthAsync(account, ct);

    public System.Threading.Tasks.Task<ChannelSendResult> SendAsync(ChannelAccount account, Conversation conversation, ConversationMessage message, CancellationToken ct)
    {
        var call = Calls.AddOrUpdate(message.Body, 1, (_, n) => n + 1);
        return Scripts.TryGetValue(message.Body, out var script) ? script(call) : _sandbox.SendAsync(account, conversation, message, ct);
    }
}

/// <summary>The API with the scripted sandbox and without Hangfire's server: the tests run the jobs themselves.</summary>
public sealed class ConversationJobsFactory : CrmApiFactory
{
    public ScriptedSandboxProvider Sandbox { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IChannelProvider>();
            services.AddSingleton<IChannelProvider>(Sandbox);
            foreach (var hangfire in services.Where(d => d.ServiceType == typeof(IHostedService)
                         && ((d.ImplementationType?.Namespace ?? d.ImplementationFactory?.Method.DeclaringType?.Namespace ?? string.Empty)
                             .StartsWith("Hangfire", StringComparison.Ordinal))).ToList())
            {
                services.Remove(hangfire);
            }
        });
    }
}

/// <summary>
/// Step A5: outbound dispatch (reply → Sent / Failed, retries with backoff up to 5 attempts, claims) and the
/// first-response SLA sweep (breach, notifications, idempotency, what it leaves alone), tenant by tenant. Channel
/// accounts are named "t-a5 …"; they, their conversations and the notifications about them are removed afterwards.
/// </summary>
public sealed class ConversationJobsTests : IClassFixture<ConversationJobsFactory>, IAsyncLifetime
{
    private const string Dev = CrmApiFactory.DevTenant;
    private const string Dev2 = CrmApiFactory.SecondDevTenant;
    private const string Manager = CrmApiFactory.ManagerId;
    private const string Rep = CrmApiFactory.RepId;
    private const string ChannelPrefix = "t-a5 ";

    private readonly ConversationJobsFactory _api;
    private readonly HttpClient _client;
    private readonly string _run = $"a5{Guid.NewGuid():N}"[..12];

    public ConversationJobsTests(ConversationJobsFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    public System.Threading.Tasks.Task InitializeAsync() => System.Threading.Tasks.Task.CompletedTask;

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        foreach (var tenant in new[] { Dev, Dev2 })
        {
            await _api.WithDb(tenant, async db =>
            {
                var channels = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(ChannelPrefix)).Select(a => a.Id).ToListAsync();
                var conversations = await db.Set<Conversation>().Where(c => channels.Contains(c.ChannelAccountId)).ToListAsync();
                var ids = conversations.Select(c => c.Id).ToList();
                db.RemoveRange(await db.Set<Notification>().Where(n => n.TargetEntityId != null && ids.Contains(n.TargetEntityId.Value)).ToListAsync());
                db.RemoveRange(conversations); // messages cascade
                await db.SaveChangesAsync();
                db.RemoveRange(await db.Set<ChannelAccount>().Where(a => channels.Contains(a.Id)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- outbound dispatch ----

    [Fact]
    public async Task A_reply_is_sent_at_once_through_the_sandbox()
    {
        var conversation = await Conversation(Dev, await Channel(Dev, ChannelType.Sandbox), owner: null);
        var text = $"{_run} your quote is ready";
        using var reply = await Reply(conversation, text);
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode);
        var view = (await Json(reply)).RootElement;
        Assert.Equal("Sent", view.GetProperty("deliveryStatus").GetString());
        Assert.Equal(1, view.GetProperty("sendAttempts").GetInt32());

        var stored = await Message(Dev, view.GetProperty("id").GetGuid());
        Assert.Equal(MessageDeliveryStatus.Sent, stored.DeliveryStatus);
        Assert.StartsWith("sandbox-out-", stored.ExternalMessageId);
        Assert.Null(stored.NextAttemptAt);
        Assert.Null(stored.ErrorMessage);
        Assert.Equal(1, _api.Sandbox.Calls[text]);

        // Sent once only: dispatching it again does nothing.
        Assert.Equal(MessageDeliveryStatus.Sent, await Dispatch(Dev, stored.Id));
        Assert.Equal(1, _api.Sandbox.Calls[text]);
    }

    [Fact]
    public async Task A_failing_send_is_retried_with_backoff_up_to_five_attempts_and_the_error_is_cleaned()
    {
        var conversation = await Conversation(Dev, await Channel(Dev, ChannelType.Sandbox), owner: null);
        var text = $"{_run} the secret price is 4,200";
        _api.Sandbox.Scripts[text] = call => System.Threading.Tasks.Task.FromResult(
            new ChannelSendResult(false, null, $"Timeout #{call} while sending\r\n\"{text}\"\tto +1555"));

        using var reply = await Reply(conversation, text);
        Assert.Equal(HttpStatusCode.Created, reply.StatusCode); // the reply is kept; sending failed
        var id = (await Json(reply)).RootElement.GetProperty("id").GetGuid();
        var first = await Message(Dev, id);
        Assert.Equal((MessageDeliveryStatus.Failed, 1), (first.DeliveryStatus, first.SendAttempts));
        Assert.Equal("Timeout #1 while sending \"[message]\" to +1555", first.ErrorMessage); // one line, no message text
        AssertNear(DateTime.UtcNow.AddMinutes(1), first.NextAttemptAt);

        // Not due yet: the sweep leaves it.
        await RetryDue(Dev);
        Assert.Equal(1, (await Message(Dev, id)).SendAttempts);

        // Each time it is due, one more attempt, waiting 2, 4, 8 minutes; after the fifth, none.
        foreach (var (attempt, wait) in new[] { (2, 2), (3, 4), (4, 8) })
        {
            await MakeDue(Dev, id);
            await RetryDue(Dev);
            var retried = await Message(Dev, id);
            Assert.Equal((MessageDeliveryStatus.Failed, attempt), (retried.DeliveryStatus, retried.SendAttempts));
            AssertNear(DateTime.UtcNow.AddMinutes(wait), retried.NextAttemptAt);
            Assert.StartsWith($"Timeout #{attempt}", retried.ErrorMessage);
        }
        await MakeDue(Dev, id);
        await RetryDue(Dev);
        var last = await Message(Dev, id);
        Assert.Equal((MessageDeliveryStatus.Failed, 5), (last.DeliveryStatus, last.SendAttempts));
        Assert.Null(last.NextAttemptAt);

        // Used up: neither the sweep nor a direct dispatch tries again.
        await MakeDue(Dev, id);
        await RetryDue(Dev);
        Assert.Equal(MessageDeliveryStatus.Failed, await Dispatch(Dev, id));
        Assert.Equal(5, _api.Sandbox.Calls[text]);
        Assert.Equal(5, (await Message(Dev, id)).SendAttempts);
    }

    [Fact]
    public async Task A_send_that_fails_once_is_sent_on_retry_and_a_throwing_provider_is_a_failure()
    {
        var conversation = await Conversation(Dev, await Channel(Dev, ChannelType.Sandbox), owner: null);
        var text = $"{_run} second time lucky";
        _api.Sandbox.Scripts[text] = call => call == 1
            ? throw new HttpRequestException("Connection reset by peer")
            : System.Threading.Tasks.Task.FromResult(new ChannelSendResult(true, $"ext-{_run}", null));

        using var reply = await Reply(conversation, text);
        var id = (await Json(reply)).RootElement.GetProperty("id").GetGuid();
        var failed = await Message(Dev, id);
        Assert.Equal(MessageDeliveryStatus.Failed, failed.DeliveryStatus);
        Assert.Equal("Connection reset by peer", failed.ErrorMessage);
        Assert.NotNull(failed.NextAttemptAt);

        await MakeDue(Dev, id);
        await RunJob(jobs => jobs.DispatchQueuedMessages()); // the Hangfire job itself, every active tenant
        var sent = await Message(Dev, id);
        Assert.Equal((MessageDeliveryStatus.Sent, 2, $"ext-{_run}"), (sent.DeliveryStatus, sent.SendAttempts, sent.ExternalMessageId));
        Assert.Null(sent.ErrorMessage);
        Assert.Null(sent.NextAttemptAt);
    }

    [Fact]
    public async Task A_refused_send_or_a_channel_without_a_provider_fails_for_good()
    {
        var sandbox = await Channel(Dev, ChannelType.Sandbox);
        var refusedText = $"{_run} to a blocked number";
        _api.Sandbox.Scripts[refusedText] = _ => System.Threading.Tasks.Task.FromResult(
            new ChannelSendResult(false, null, "Recipient blocked the business.", Retryable: false));
        using var refused = await Reply(await Conversation(Dev, sandbox, owner: null), refusedText);
        var refusedMessage = await Message(Dev, (await Json(refused)).RootElement.GetProperty("id").GetGuid());
        Assert.Equal((MessageDeliveryStatus.Failed, 1, "Recipient blocked the business."),
            (refusedMessage.DeliveryStatus, refusedMessage.SendAttempts, refusedMessage.ErrorMessage));
        Assert.Null(refusedMessage.NextAttemptAt);

        var whatsApp = await Channel(Dev, ChannelType.WhatsApp);
        using var noProvider = await Reply(await Conversation(Dev, whatsApp, owner: null), $"{_run} over whatsapp");
        var view = (await Json(noProvider)).RootElement;
        Assert.Equal("Failed", view.GetProperty("deliveryStatus").GetString());
        Assert.Equal("No WhatsApp provider is available yet.", view.GetProperty("errorMessage").GetString());
        Assert.Equal(JsonValueKind.Null, view.GetProperty("nextAttemptAt").ValueKind);
    }

    [Fact]
    public async Task Two_runs_at_once_send_a_message_once()
    {
        var conversation = await Conversation(Dev, await Channel(Dev, ChannelType.Sandbox), owner: null);
        var text = $"{_run} slow provider";
        _api.Sandbox.Scripts[text] = async _ =>
        {
            await System.Threading.Tasks.Task.Delay(400);
            return new ChannelSendResult(true, $"slow-{Guid.NewGuid():N}", null);
        };
        var id = await QueuedMessage(Dev, conversation, text);

        var results = await System.Threading.Tasks.Task.WhenAll(Dispatch(Dev, id), Dispatch(Dev, id), Dispatch(Dev, id));
        Assert.Equal(1, _api.Sandbox.Calls[text]);
        Assert.Single(results, r => r == MessageDeliveryStatus.Sent);
        Assert.Equal(2, results.Count(r => r is null)); // claimed by the first
        Assert.Equal((MessageDeliveryStatus.Sent, 1), ((await Message(Dev, id)).DeliveryStatus, (await Message(Dev, id)).SendAttempts));
    }

    [Fact]
    public async Task Each_tenant_dispatches_only_its_own_messages()
    {
        var dev2Conversation = await Conversation(Dev2, await Channel(Dev2, ChannelType.Sandbox), owner: null);
        var text = $"{_run} dev2 reply";
        var id = await QueuedMessage(Dev2, dev2Conversation, text, due: DateTime.UtcNow.AddMinutes(-5));

        await RetryDue(Dev);
        Assert.Equal(MessageDeliveryStatus.Queued, (await Message(Dev2, id)).DeliveryStatus);
        Assert.Null(await Dispatch(Dev, id)); // not this tenant's: not found
        Assert.False(_api.Sandbox.Calls.ContainsKey(text));

        await RetryDue(Dev2);
        Assert.Equal(MessageDeliveryStatus.Sent, (await Message(Dev2, id)).DeliveryStatus);
    }

    // ---- the first-response SLA sweep ----

    [Fact]
    public async Task An_overdue_conversation_is_breached_and_its_assignee_notified_once()
    {
        var channel = await Channel(Dev, ChannelType.Sandbox);
        var overdue = await Conversation(Dev, channel, owner: Rep, due: DateTime.UtcNow.AddMinutes(-1), name: "Overdue Olga");
        var pending = await Conversation(Dev, channel, owner: Rep, due: DateTime.UtcNow.AddMinutes(-30), status: ConversationStatus.Pending);
        var replied = await Conversation(Dev, channel, owner: Rep, due: DateTime.UtcNow.AddMinutes(-30), firstResponseAt: DateTime.UtcNow.AddMinutes(-31));
        var closed = await Conversation(Dev, channel, owner: Rep, due: DateTime.UtcNow.AddMinutes(-30), status: ConversationStatus.Closed);
        var notYet = await Conversation(Dev, channel, owner: Rep, due: DateTime.UtcNow.AddMinutes(5));

        await Sweep(Dev);
        Assert.True((await Stored(Dev, overdue)).IsSlaBreached);
        Assert.True((await Stored(Dev, pending)).IsSlaBreached);
        foreach (var untouched in new[] { replied, closed, notYet })
        {
            Assert.False((await Stored(Dev, untouched)).IsSlaBreached);
            Assert.Empty(await Notifications(Dev, untouched));
        }

        var notification = Assert.Single(await Notifications(Dev, overdue));
        Assert.Equal((Rep, ConversationSlaSweep.NotificationTitle, "Conversation", false),
            (notification.UserId, notification.Title, notification.TargetEntityName, notification.IsRead));
        Assert.Contains("Overdue Olga on t-a5 Sandbox has waited past the first-response target", notification.Body);

        // Again, and through the Hangfire job: nothing new.
        await Sweep(Dev);
        await RunJob(jobs => jobs.CheckConversationSla());
        Assert.Single(await Notifications(Dev, overdue));
        Assert.Single(await Notifications(Dev, pending));

        // The breach is audited as a system change of the conversation.
        var audit = await _api.WithDb(db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == nameof(Conversation) && a.EntityId == overdue.ToString() && a.Action == "Update").ToListAsync());
        var update = Assert.Single(audit);
        Assert.Contains("IsSlaBreached", update.Changes);
        Assert.Null(update.ActorId);
    }

    [Fact]
    public async Task An_unassigned_breach_goes_to_the_workspace_admins_and_managers()
    {
        var channel = await Channel(Dev, ChannelType.Sandbox);
        var unassigned = await Conversation(Dev, channel, owner: null, due: DateTime.UtcNow.AddMinutes(-2));
        var admin = await _api.WithServices(async sp =>
        {
            var email = $"{_run}-admin@example.com";
            var users = sp.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<CRM.Auth.AppUser>>();
            var user = new CRM.Auth.AppUser { UserName = email, Email = email, EmailConfirmed = true, TenantId = Dev, UserType = CRM.Auth.UserType.InternalStaff };
            Assert.True((await users.CreateAsync(user)).Succeeded);
            Assert.True((await users.AddToRoleAsync(user, "CRM.Admin")).Succeeded);
            return user;
        });
        try
        {
            await Sweep(Dev);
            var recipients = (await Notifications(Dev, unassigned)).Select(n => n.UserId).ToList();
            Assert.Contains(Manager, recipients); // the rep reports to the manager
            Assert.Contains(admin.Id, recipients);
            Assert.DoesNotContain(Rep, recipients);
            Assert.Equal(recipients.Count, recipients.Distinct().Count());
            Assert.All(await Notifications(Dev, unassigned), n => Assert.EndsWith("and nobody is assigned.", n.Body));
        }
        finally
        {
            await _api.WithServices(async sp => (await sp.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<CRM.Auth.AppUser>>().DeleteAsync(admin)).Succeeded);
        }
    }

    [Fact]
    public async Task A_breach_already_announced_is_not_announced_again()
    {
        var channel = await Channel(Dev, ChannelType.Sandbox);
        var id = await Conversation(Dev, channel, owner: Rep, due: DateTime.UtcNow.AddMinutes(-3));
        await Sweep(Dev);
        Assert.Single(await Notifications(Dev, id));

        // The flag cleared by hand (as if a run had saved the notification but not the flag): flagged again, no repeat.
        await _api.WithDb(async db => { (await db.Set<Conversation>().SingleAsync(c => c.Id == id)).IsSlaBreached = false; return await db.SaveChangesAsync(); });
        await Sweep(Dev);
        Assert.True((await Stored(Dev, id)).IsSlaBreached);
        Assert.Single(await Notifications(Dev, id));
    }

    [Fact]
    public async Task Each_tenant_sweeps_only_its_own_conversations()
    {
        var owner = Guid.NewGuid().ToString();
        var dev2 = await Conversation(Dev2, await Channel(Dev2, ChannelType.Sandbox), owner: owner, due: DateTime.UtcNow.AddMinutes(-4));

        await Sweep(Dev);
        Assert.False((await Stored(Dev2, dev2)).IsSlaBreached);
        await Sweep(Dev2);
        Assert.True((await Stored(Dev2, dev2)).IsSlaBreached);
        var notification = Assert.Single(await Notifications(Dev2, dev2));
        Assert.Equal((owner, Dev2), (notification.UserId, notification.TenantId));
        Assert.Empty(await Notifications(Dev, dev2));
    }

    // ---- fixtures ----

    private Task<Guid> Channel(string tenant, ChannelType type) => _api.WithDb(tenant, async db =>
    {
        var account = new ChannelAccount { Id = Guid.NewGuid(), ChannelType = type, Name = ChannelPrefix + type, CreatedBy = "0" };
        db.Add(account);
        await db.SaveChangesAsync();
        return account.Id;
    });

    private Task<Guid> Conversation(string tenant, Guid channel, string? owner, DateTime? due = null, string? name = null,
        ConversationStatus status = ConversationStatus.Open, DateTime? firstResponseAt = null) => _api.WithDb(tenant, async db =>
    {
        var at = (due ?? DateTime.UtcNow.AddMinutes(10)).AddMinutes(-15);
        var conversation = new Conversation
        {
            Id = Guid.NewGuid(), ChannelAccountId = channel, ExternalThreadId = $"{_run}-{Guid.NewGuid():N}", CustomerHandle = $"{_run}-customer",
            CustomerDisplayName = name, Status = status, OwnerId = owner, FirstInboundAt = at, FirstResponseDueAt = due ?? DateTime.UtcNow.AddMinutes(10),
            FirstResponseAt = firstResponseAt, LastMessageAt = at, UnreadCount = 1, CreatedBy = "0",
        };
        db.Add(conversation);
        await db.SaveChangesAsync();
        return conversation.Id;
    });

    private Task<Guid> QueuedMessage(string tenant, Guid conversation, string body, DateTime? due = null) => _api.WithDb(tenant, async db =>
    {
        var channel = await db.Set<Conversation>().Where(c => c.Id == conversation).Select(c => c.ChannelAccountId).SingleAsync();
        var message = new ConversationMessage
        {
            Id = Guid.NewGuid(), ConversationId = conversation, ChannelAccountId = channel, Direction = MessageDirection.Outbound, Body = body,
            AuthorUserId = Manager, DeliveryStatus = MessageDeliveryStatus.Queued, NextAttemptAt = due ?? DateTime.UtcNow.AddMinutes(1), CreatedBy = "0",
        };
        db.Add(message);
        await db.SaveChangesAsync();
        return message.Id;
    });

    // ---- helpers ----

    private async Task<HttpResponseMessage> Reply(Guid conversation, string text)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{Dev}/CRM/Conversations/v1/{conversation}/replies")
        {
            Content = JsonContent.Create(new { text }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: Manager));
        return await _client.SendAsync(request);
    }

    private Task<MessageDeliveryStatus?> Dispatch(string tenant, Guid id) =>
        InScope(tenant, sp => sp.GetRequiredService<OutboundMessageDispatcher>().DispatchAsync(id, default));

    private Task<int> RetryDue(string tenant) =>
        InScope(tenant, sp => sp.GetRequiredService<OutboundMessageDispatcher>().RetryDueAsync(default));

    private Task<int> Sweep(string tenant) =>
        InScope(tenant, sp => sp.GetRequiredService<ConversationSlaSweep>().RunAsync(tenant, default));

    private Task<int> RunJob(Func<CRM.BackgroundServices, System.Threading.Tasks.Task> job) =>
        _api.WithServices(async sp =>
        {
            await job(ActivatorUtilities.CreateInstance<CRM.BackgroundServices>(sp));
            return 0;
        });

    /// <summary>Its own scope with the tenant set, as a job or the reply's dispatch has.</summary>
    private async Task<T> InScope<T>(string tenant, Func<IServiceProvider, Task<T>> work)
    {
        using var scope = _api.Services.CreateScope();
        using (scope.ServiceProvider.GetRequiredService<BuildingBlocks.Tenancy.ITenantScope>().Begin(tenant))
        {
            return await work(scope.ServiceProvider);
        }
    }

    private Task<int> MakeDue(string tenant, Guid id) => _api.WithDb(tenant, db => db.Set<ConversationMessage>()
        .Where(m => m.Id == id && m.NextAttemptAt != null).ExecuteUpdateAsync(s => s.SetProperty(m => m.NextAttemptAt, DateTime.UtcNow.AddSeconds(-1))));

    private Task<ConversationMessage> Message(string tenant, Guid id) =>
        _api.WithDb(tenant, db => db.Set<ConversationMessage>().AsNoTracking().SingleAsync(m => m.Id == id));

    private Task<Conversation> Stored(string tenant, Guid id) =>
        _api.WithDb(tenant, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == id));

    private Task<List<Notification>> Notifications(string tenant, Guid conversation) =>
        _api.WithDb(tenant, db => db.Set<Notification>().AsNoTracking().Where(n => n.TargetEntityId == conversation).ToListAsync());

    private static void AssertNear(DateTime expected, DateTime? actual) =>
        Assert.InRange(actual!.Value, expected.AddSeconds(-30), expected.AddSeconds(30));

    private static async Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());
}
