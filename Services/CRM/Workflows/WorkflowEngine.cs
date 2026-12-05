using CRM.Audit;
using CRM.Auth;
using CRM.Conversations;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Workflows
{
    /// <summary>Something that happened that rules may react to.</summary>
    public sealed record WorkflowEvent(WorkflowTrigger Trigger, string TenantId, Guid EntityId, Guid? MessageId = null, bool IsNewConversation = false)
    {
        public string EntityType => Trigger == WorkflowTrigger.LeadCreated ? "Lead" : "Conversation";

        public static WorkflowEvent LeadCreated(string tenantId, Guid leadId) => new(WorkflowTrigger.LeadCreated, tenantId, leadId);

        public static WorkflowEvent InboundMessage(string tenantId, Guid conversationId, Guid messageId, bool isNewConversation) =>
            new(WorkflowTrigger.InboundMessageReceived, tenantId, conversationId, messageId, isNewConversation);
    }

    /// <summary>
    /// Marks the code running a workflow (flows with the async call). Anything a rule's action causes is never a new
    /// workflow event: the runner ignores events raised while a run is in progress, so rules cannot trigger each other.
    /// </summary>
    public static class WorkflowExecutionScope
    {
        private static readonly AsyncLocal<bool> Running = new();

        public static bool IsRunning => Running.Value;

        public static IDisposable Begin()
        {
            var previous = Running.Value;
            Running.Value = true;
            return new Restore(previous);
        }

        private sealed class Restore : IDisposable
        {
            private readonly bool _previous;
            public Restore(bool previous) => _previous = previous;
            public void Dispose() => Running.Value = _previous;
        }
    }

    /// <summary>
    /// Where the rest of the app raises workflow events: after the lead or the inbound messages are saved. Runs the
    /// rules at once, in their own DI scope and tenant scope (not tied to the caller's DbContext or cancellation), and
    /// never fails the caller: a broken run is logged and recorded as Failed by the engine where it can be.
    /// </summary>
    public sealed class WorkflowRunner
    {
        private readonly IServiceScopeFactory _scopes;
        private readonly BuildingBlocks.Tenancy.ITenantScope _tenantScope;
        private readonly ILogger<WorkflowRunner> _logger;

        public WorkflowRunner(IServiceScopeFactory scopes, BuildingBlocks.Tenancy.ITenantScope tenantScope, ILogger<WorkflowRunner> logger)
        {
            _scopes = scopes;
            _tenantScope = tenantScope;
            _logger = logger;
        }

        public async System.Threading.Tasks.Task RunAsync(IReadOnlyList<WorkflowEvent> events)
        {
            if (events.Count == 0) return;
            if (WorkflowExecutionScope.IsRunning)
            {
                _logger.LogDebug("Workflow events raised by a workflow action are ignored ({Count})", events.Count);
                return;
            }
            using var running = WorkflowExecutionScope.Begin();
            foreach (var e in events)
            {
                if (string.IsNullOrWhiteSpace(e.TenantId)) continue;
                try
                {
                    using (_tenantScope.Begin(e.TenantId))
                    await using (var scope = _scopes.CreateAsyncScope())
                    {
                        await scope.ServiceProvider.GetRequiredService<WorkflowEngine>().RunAsync(e, CancellationToken.None);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Workflow {Trigger} for {EntityType} {EntityId} could not run", e.Trigger, e.EntityType, e.EntityId);
                }
            }
        }

        public System.Threading.Tasks.Task RunAsync(WorkflowEvent e) => RunAsync(new[] { e });
    }

    /// <summary>
    /// Runs the current tenant's enabled rules for one event, in execution order. A rule whose conditions do not match
    /// does nothing and is not recorded. For a matching one, its action's changes and its execution log row are saved
    /// together (one rule failing does not undo another), audited as the rule (System, <c>workflow:{id}</c>).
    /// <list type="bullet">
    /// <item>Loop guards for InboundMessageReceived: an inbound message that repeats an automated reply of the last hour
    /// in that conversation (an echo) runs no action; SendAutoReply waits its cooldown per rule and conversation, and a
    /// conversation gets at most <see cref="MaxAutoRepliesPerHour"/> automated replies an hour. Automated replies are
    /// outbound: they never reach inbound processing, and events raised during a run are ignored.</item>
    /// <item>Summaries are fixed text and ids only; exception messages are not kept.</item>
    /// </list>
    /// </summary>
    public sealed class WorkflowEngine
    {
        public const int MaxAutoRepliesPerHour = 3;
        public static readonly TimeSpan EchoWindow = TimeSpan.FromHours(1);
        public const string AutoReplySenderName = "Automated reply";

        private readonly ApplicationDbContext _db;
        private readonly AuthDbContext _authDb;
        private readonly IServiceScopeFactory _scopes;
        private readonly CRM.Realtime.ICrmRealtime _realtime;
        private readonly ILogger<WorkflowEngine> _logger;

        public WorkflowEngine(ApplicationDbContext db, AuthDbContext authDb, IServiceScopeFactory scopes, CRM.Realtime.ICrmRealtime realtime,
            ILogger<WorkflowEngine> logger)
        {
            _db = db;
            _authDb = authDb;
            _scopes = scopes;
            _realtime = realtime;
            _logger = logger;
        }

        private sealed class RunState
        {
            public bool LeadAssigned;
            public bool IsEcho;
        }

        /// <summary>What an action did, and what to do once it is saved (send the reply, hints).</summary>
        private sealed record Outcome(WorkflowRunStatus Status, string Summary, Func<System.Threading.Tasks.Task>? AfterSave = null)
        {
            public static Outcome Ok(string summary, Func<System.Threading.Tasks.Task>? after = null) => new(WorkflowRunStatus.Succeeded, summary, after);
            public static Outcome Skip(string summary) => new(WorkflowRunStatus.Skipped, summary);
            public static Outcome Fail(string summary) => new(WorkflowRunStatus.Failed, summary);
        }

        public async System.Threading.Tasks.Task RunAsync(WorkflowEvent e, CancellationToken ct)
        {
            var rules = await _db.Set<WorkflowRule>().AsNoTracking()
                .Where(r => r.IsEnabled && r.Trigger == e.Trigger)
                .OrderBy(r => r.ExecutionOrder).ThenBy(r => r.CreatedAt).ThenBy(r => r.Id)
                .ToListAsync(ct);
            if (rules.Count == 0) return;

            var state = new RunState();
            var facts = e.Trigger == WorkflowTrigger.LeadCreated ? await LeadFactsAsync(e, ct) : await InboundFactsAsync(e, state, ct);
            if (facts is null) return; // the record is gone

            var ran = 0;
            foreach (var rule in rules)
            {
                IReadOnlyList<WorkflowCondition> conditions;
                try
                {
                    conditions = WorkflowDefinitions.ParseConditions(rule.Conditions);
                }
                catch (System.Text.Json.JsonException)
                {
                    await RecordAsync(rule, e, Outcome.Fail("The rule's conditions cannot be read. Edit and save the rule again."), ct);
                    continue;
                }
                if (!WorkflowDefinitions.Matches(conditions, facts)) continue;

                ran++;
                var actor = new AuditActor(AuditActorTypes.System, $"workflow:{rule.Id}", null, Clip($"Workflow: {rule.Name}", 250), null, null);
                using (AuditActorOverride.Begin(actor))
                {
                    Outcome outcome;
                    try
                    {
                        outcome = state.IsEcho
                            ? Outcome.Skip("Loop guard: the message repeats an automated reply sent in this conversation within the last hour.")
                            : await ExecuteAsync(rule, e, state, ct);
                        await RecordAsync(rule, e, outcome, ct);
                    }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        // The message may hold customer data or SQL: only the type is kept.
                        _logger.LogWarning(ex, "Workflow rule {RuleId} failed on {EntityType} {EntityId}", rule.Id, e.EntityType, e.EntityId);
                        _db.ChangeTracker.Clear();
                        state.LeadAssigned = state.LeadAssigned && rule.Action != WorkflowAction.AssignOwner;
                        outcome = Outcome.Fail($"Unexpected error ({ex.GetType().Name}). Nothing of this rule was saved.");
                        await RecordAsync(rule, e, outcome, ct);
                    }
                    if (outcome is { Status: WorkflowRunStatus.Succeeded, AfterSave: { } after })
                    {
                        try
                        {
                            await after();
                        }
                        catch (Exception ex)
                        {
                            _logger.LogWarning(ex, "Workflow rule {RuleId}: follow-up after saving failed", rule.Id);
                        }
                    }
                }
            }
            if (ran > 0)
            {
                _logger.LogInformation("Workflow {Trigger} on {EntityType} {EntityId}: {Count} rules ran", e.Trigger, e.EntityType, e.EntityId, ran);
            }
        }

        private async System.Threading.Tasks.Task RecordAsync(WorkflowRule rule, WorkflowEvent e, Outcome outcome, CancellationToken ct)
        {
            _db.Add(new WorkflowExecutionLog
            {
                Id = Guid.NewGuid(),
                RuleId = rule.Id,
                RuleName = Clip(rule.Name, WorkflowRule.NameMaxLength),
                Trigger = e.Trigger,
                Action = rule.Action,
                EntityType = e.EntityType,
                EntityId = e.EntityId,
                Status = outcome.Status,
                Summary = Clip(outcome.Summary, WorkflowExecutionLog.SummaryMaxLength),
                CreatedAt = DateTime.UtcNow,
                CreatedBy = "0",
            });
            await _db.SaveChangesAsync(ct);
            _db.ChangeTracker.Clear();
        }

        // ---- facts ----

        private async System.Threading.Tasks.Task<WorkflowFacts?> LeadFactsAsync(WorkflowEvent e, CancellationToken ct)
        {
            var lead = await _db.Set<CRM.Models.Lead>().AsNoTracking().FirstOrDefaultAsync(l => l.Id == e.EntityId, ct);
            if (lead is null) return null;
            return new WorkflowFacts()
                .Set("sourceChannel", lead.SourceChannel).Set("company", lead.Company).Set("title", lead.Title)
                .Set("industry", lead.Industry).Set("country", lead.Country).Set("city", lead.City).Set("email", lead.Email)
                .Set("amount", lead.Amount);
        }

        private async System.Threading.Tasks.Task<WorkflowFacts?> InboundFactsAsync(WorkflowEvent e, RunState state, CancellationToken ct)
        {
            var conversation = await _db.Set<Conversation>().AsNoTracking().FirstOrDefaultAsync(c => c.Id == e.EntityId, ct);
            if (conversation is null) return null;
            var channelType = await _db.Set<ChannelAccount>().AsNoTracking().Where(a => a.Id == conversation.ChannelAccountId)
                .Select(a => (ChannelType?)a.ChannelType).FirstOrDefaultAsync(ct);
            var message = e.MessageId is { } id
                ? await _db.Set<ConversationMessage>().AsNoTracking().FirstOrDefaultAsync(m => m.Id == id && m.Direction == MessageDirection.Inbound, ct)
                : null;
            var text = message?.Body ?? string.Empty;

            var since = DateTime.UtcNow - EchoWindow;
            var automated = await _db.Set<ConversationMessage>().AsNoTracking()
                .Where(m => m.ConversationId == conversation.Id && m.Direction == MessageDirection.Outbound && m.WorkflowRuleId != null && m.CreatedAt >= since)
                .Select(m => m.Body).ToListAsync(ct);
            state.IsEcho = text.Trim().Length > 0 && automated.Any(b => string.Equals(b.Trim(), text.Trim(), StringComparison.OrdinalIgnoreCase));

            return new WorkflowFacts()
                .Set("channelType", channelType?.ToString()).Set("channelAccountId", conversation.ChannelAccountId.ToString())
                .Set("messageText", text).Set("isNewConversation", e.IsNewConversation).Set("isAssigned", conversation.OwnerId is not null)
                .Set("isLinked", conversation.LeadId is not null || conversation.ContactId is not null || conversation.AccountId is not null
                                 || conversation.OpportunityId is not null);
        }

        // ---- actions ----

        private System.Threading.Tasks.Task<Outcome> ExecuteAsync(WorkflowRule rule, WorkflowEvent e, RunState state, CancellationToken ct) =>
            rule.Action switch
            {
                WorkflowAction.AssignOwner => AssignAsync(rule, WorkflowDefinitions.ParseConfig<AssignOwnerConfig>(rule.ActionConfig), e, state, ct),
                WorkflowAction.CreateFollowUpTask => FollowUpAsync(WorkflowDefinitions.ParseConfig<FollowUpTaskConfig>(rule.ActionConfig), e, ct),
                WorkflowAction.SendAutoReply when e.Trigger == WorkflowTrigger.InboundMessageReceived =>
                    AutoReplyAsync(rule, WorkflowDefinitions.ParseConfig<AutoReplyConfig>(rule.ActionConfig), e, ct),
                _ => System.Threading.Tasks.Task.FromResult(Outcome.Fail($"{rule.Action} cannot run on {e.Trigger}.")),
            };

        private async System.Threading.Tasks.Task<Outcome> AssignAsync(WorkflowRule rule, AssignOwnerConfig config, WorkflowEvent e, RunState state,
            CancellationToken ct)
        {
            CRM.Models.Lead? lead = null;
            Conversation? conversation = null;
            if (e.Trigger == WorkflowTrigger.LeadCreated)
            {
                if (state.LeadAssigned) return Outcome.Skip("Already assigned by an earlier rule for this lead.");
                lead = await _db.Set<CRM.Models.Lead>().FirstOrDefaultAsync(l => l.Id == e.EntityId, ct);
                if (lead is null) return Outcome.Skip("The lead no longer exists.");
            }
            else
            {
                conversation = await _db.Set<Conversation>().FirstOrDefaultAsync(c => c.Id == e.EntityId, ct);
                if (conversation is null) return Outcome.Skip("The conversation no longer exists.");
                if (conversation.OwnerId is not null && config.OnlyIfUnassigned) return Outcome.Skip("The conversation is already assigned.");
            }

            string user;
            string how;
            var staff = await ActiveStaffAsync(e.TenantId, ct);
            if (config.Mode == AssignMode.Specific)
            {
                if (!staff.Contains(config.UserId!, StringComparer.OrdinalIgnoreCase))
                {
                    return Outcome.Fail($"User {config.UserId} is not an active staff user of this workspace. Choose another user.");
                }
                user = staff.First(s => string.Equals(s, config.UserId, StringComparison.OrdinalIgnoreCase));
                how = "specific user";
            }
            else
            {
                var pool = config.UserIds.Count == 0
                    ? staff
                    : staff.Where(s => config.UserIds.Contains(s, StringComparer.OrdinalIgnoreCase)).ToList();
                if (pool.Count == 0) return Outcome.Fail("Round robin has no active staff user to assign to.");
                if (await NextInTurnAsync(rule.Id, pool, ct) is not { } next) return Outcome.Fail("Round robin could not take a turn; try again.");
                user = next;
                how = $"round robin of {pool.Count}";
            }

            if (lead is not null)
            {
                state.LeadAssigned = true;
                if (lead.OwnerId == user) return Outcome.Ok($"Lead already owned by user {user} ({how}).");
                lead.OwnerId = user;
                return Outcome.Ok($"Lead assigned to user {user} ({how}).");
            }
            if (conversation!.OwnerId == user) return Outcome.Ok($"Conversation already assigned to user {user} ({how}).");
            conversation.OwnerId = user;
            var tenantId = e.TenantId;
            var id = conversation.Id;
            return Outcome.Ok($"Conversation assigned to user {user} ({how}).",
                () => _realtime.ConversationUpdatedAsync(tenantId, id, CRM.Realtime.ConversationReasons.Assigned));
        }

        /// <summary>
        /// The next user after the rule's cursor (id order, wrapping round), taken with a conditional update so two runs
        /// at once never take the same turn. Null after repeated contention.
        /// </summary>
        private async System.Threading.Tasks.Task<string?> NextInTurnAsync(Guid ruleId, IReadOnlyList<string> pool, CancellationToken ct)
        {
            var ordered = pool.OrderBy(u => u, StringComparer.Ordinal).ToList();
            for (var attempt = 0; attempt < 5; attempt++)
            {
                var last = await _db.Set<WorkflowRule>().AsNoTracking().Where(r => r.Id == ruleId).Select(r => r.LastAssignedUserId).FirstOrDefaultAsync(ct);
                var next = (last is null ? null : ordered.FirstOrDefault(u => string.CompareOrdinal(u, last) > 0)) ?? ordered[0];
                var taken = last is null
                    ? await _db.Set<WorkflowRule>().Where(r => r.Id == ruleId && r.LastAssignedUserId == null)
                        .ExecuteUpdateAsync(s => s.SetProperty(r => r.LastAssignedUserId, next), ct)
                    : await _db.Set<WorkflowRule>().Where(r => r.Id == ruleId && r.LastAssignedUserId == last)
                        .ExecuteUpdateAsync(s => s.SetProperty(r => r.LastAssignedUserId, next), ct);
                if (taken == 1) return next;
            }
            return null;
        }

        private async System.Threading.Tasks.Task<Outcome> FollowUpAsync(FollowUpTaskConfig config, WorkflowEvent e, CancellationToken ct)
        {
            var task = new CRM.Models.Task
            {
                Id = Guid.NewGuid(),
                Description = config.Subject,
                Status = "Not Started",
                DeliveryDate = DateTime.UtcNow + (config.DueUnit == DueUnit.Hours ? TimeSpan.FromHours(config.DueIn) : TimeSpan.FromDays(config.DueIn)),
                CreatedBy = "0",
            };
            string? owner;
            if (e.Trigger == WorkflowTrigger.LeadCreated)
            {
                var lead = await _db.Set<CRM.Models.Lead>().AsNoTracking().Where(l => l.Id == e.EntityId)
                    .Select(l => new { l.Id, l.OwnerId }).FirstOrDefaultAsync(ct);
                if (lead is null) return Outcome.Skip("The lead no longer exists.");
                task.LeadId = lead.Id;
                owner = lead.OwnerId;
            }
            else
            {
                var conversation = await _db.Set<Conversation>().AsNoTracking().FirstOrDefaultAsync(c => c.Id == e.EntityId, ct);
                if (conversation is null) return Outcome.Skip("The conversation no longer exists.");
                task.ConversationId = conversation.Id;
                task.LeadId = conversation.LeadId;
                task.ContactId = conversation.ContactId;
                task.AccountId = conversation.AccountId;
                task.OpportunityId = conversation.OpportunityId;
                owner = conversation.OwnerId;
            }

            if (config.AssignTo == TaskAssignee.Specific)
            {
                var staff = await ActiveStaffAsync(e.TenantId, ct);
                if (!staff.Contains(config.UserId!, StringComparer.OrdinalIgnoreCase))
                {
                    return Outcome.Fail($"User {config.UserId} is not an active staff user of this workspace. Choose another user.");
                }
                owner = config.UserId;
            }
            task.AssignedTo = VisibleOwners.IsRealUserId(owner) ? owner!.Trim() : null;
            _db.Add(task);
            return Outcome.Ok($"Follow-up task {task.Id} created, due {task.DeliveryDate:yyyy-MM-dd HH:mm} UTC, "
                              + (task.AssignedTo is null ? "unassigned." : $"for user {task.AssignedTo}."));
        }

        private async System.Threading.Tasks.Task<Outcome> AutoReplyAsync(WorkflowRule rule, AutoReplyConfig config, WorkflowEvent e, CancellationToken ct)
        {
            var conversation = await _db.Set<Conversation>().FirstOrDefaultAsync(c => c.Id == e.EntityId, ct);
            if (conversation is null) return Outcome.Skip("The conversation no longer exists.");
            if (conversation.Status == ConversationStatus.Closed) return Outcome.Skip("The conversation is closed.");

            var now = DateTime.UtcNow;
            var cooldownSince = now.AddMinutes(-config.CooldownMinutes);
            var automated = _db.Set<ConversationMessage>().AsNoTracking()
                .Where(m => m.ConversationId == conversation.Id && m.Direction == MessageDirection.Outbound && m.WorkflowRuleId != null);
            if (await automated.AnyAsync(m => m.WorkflowRuleId == rule.Id && m.CreatedAt >= cooldownSince, ct))
            {
                return Outcome.Skip($"Cooldown: this rule already replied in this conversation within {config.CooldownMinutes} minutes.");
            }
            var hourAgo = now.AddHours(-1);
            if (await automated.CountAsync(m => m.CreatedAt >= hourAgo, ct) >= MaxAutoRepliesPerHour)
            {
                return Outcome.Skip($"Loop guard: the conversation already had {MaxAutoRepliesPerHour} automated replies in the last hour.");
            }

            var message = new ConversationMessage
            {
                Id = Guid.NewGuid(),
                ConversationId = conversation.Id,
                ChannelAccountId = conversation.ChannelAccountId,
                Direction = MessageDirection.Outbound,
                Body = config.Text,
                SenderName = AutoReplySenderName,
                DeliveryStatus = MessageDeliveryStatus.Queued,
                CreatedAt = now,
                NextAttemptAt = now + OutboundMessageDispatcher.DispatchGrace, // the sweep's, if the dispatch below does not run
                WorkflowRuleId = rule.Id,
                CreatedBy = "0",
            };
            _db.Add(message);
            // Not a first response: an automated reply does not stop the SLA clock (FirstResponseAt stays unset).
            conversation.LastMessageAt = now;
            conversation.LastMessagePreview = ChannelDeliveryProcessor.Preview(config.Text);
            var tenantId = e.TenantId;
            var conversationId = conversation.Id;
            return Outcome.Ok($"Automated reply {message.Id} queued.", async () =>
            {
                await _realtime.MessageCreatedAsync(tenantId, conversationId, message.Id, MessageDirection.Outbound);
                await _realtime.ConversationUpdatedAsync(tenantId, conversationId, CRM.Realtime.ConversationReasons.Message);
                // Sent at once in a scope of its own (as a person's reply is); a failure stays on the message for the sweep.
                await using var scope = _scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<OutboundMessageDispatcher>().DispatchAsync(message.Id, CancellationToken.None);
            });
        }

        /// <summary>
        /// The workspace's active staff users, by id: staff accounts of this tenant with a confirmed e-mail that are not
        /// locked out.
        /// </summary>
        private async System.Threading.Tasks.Task<List<string>> ActiveStaffAsync(string tenantId, CancellationToken ct) =>
            await WorkflowStaff.ActiveQuery(_authDb, tenantId).Select(u => u.Id).ToListAsync(ct);

        private static string Clip(string text, int max) => text.Length <= max ? text : text[..(max - 1)] + "…";
    }

    /// <summary>Who workflows may assign leads, conversations and tasks to.</summary>
    public static class WorkflowStaff
    {
        public static IQueryable<AppUser> ActiveQuery(AuthDbContext authDb, string tenantId)
        {
            var now = DateTimeOffset.UtcNow;
            return authDb.Users.AsNoTracking()
                .Where(u => u.TenantId == tenantId && u.UserType == UserType.InternalStaff && u.EmailConfirmed
                            && (u.LockoutEnd == null || u.LockoutEnd <= now))
                .OrderBy(u => u.Id);
        }
    }

    /// <summary>
    /// Workflow events a command raised (per DI scope: one request or call). They run once the command's transaction is
    /// committed (<see cref="WorkflowDispatchBehavior{TRequest, TResponse}"/>): rules run in a scope of their own, which
    /// could not read, and would wait on, rows of a transaction still open.
    /// </summary>
    public sealed class WorkflowEventQueue
    {
        private readonly List<WorkflowEvent> _pending = new();

        public void Add(WorkflowEvent e) => _pending.Add(e);

        public IReadOnlyList<WorkflowEvent> Take()
        {
            var taken = _pending.ToList();
            _pending.Clear();
            return taken;
        }

        public void Clear() => _pending.Clear();
    }

    /// <summary>
    /// Outside the transaction behavior: after the outermost command has committed, runs the workflow events it queued.
    /// A command that failed (rolled back) drops them. A command nested in another's transaction leaves them to the
    /// outer one.
    /// </summary>
    public sealed class WorkflowDispatchBehavior<TRequest, TResponse> : MediatR.IPipelineBehavior<TRequest, TResponse>
        where TRequest : notnull
    {
        private readonly WorkflowEventQueue _queue;
        private readonly BuildingBlocks.EFCore.IDbContext _db;
        private readonly WorkflowRunner _runner;

        public WorkflowDispatchBehavior(WorkflowEventQueue queue, BuildingBlocks.EFCore.IDbContext db, WorkflowRunner runner)
        {
            _queue = queue;
            _db = db;
            _runner = runner;
        }

        public async System.Threading.Tasks.Task<TResponse> Handle(TRequest request, MediatR.RequestHandlerDelegate<TResponse> next,
            CancellationToken cancellationToken)
        {
            TResponse response;
            try
            {
                response = await next();
            }
            catch
            {
                if (!_db.HasActiveTransaction) _queue.Clear();
                throw;
            }
            if (!_db.HasActiveTransaction)
            {
                await _runner.RunAsync(_queue.Take());
            }
            return response;
        }
    }

    public static class WorkflowServiceCollectionExtensions
    {
        public static IServiceCollection AddCrmWorkflows(this IServiceCollection services)
        {
            services.AddScoped<WorkflowRunner>();
            services.AddScoped<WorkflowEngine>();
            services.AddScoped<WorkflowEventQueue>();
            return services;
        }
    }
}
