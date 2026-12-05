using System.Globalization;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Conversations;
using CRM.Data;
using CRM.OpportunityStage;
using CRM.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace CRM.ExecutiveSummary
{
    // ---- the contract (GET api/{tenant}/CRM/ExecutiveSummary/v1) ----

    /// <summary>The filters as applied. ThresholdSource: "query", "workspace" (module parameter HighValueThreshold) or "default".</summary>
    public sealed record ExecutiveSummaryFilters(DateTime? From, DateTime? To, string? OwnerId, string? Channel, decimal HighValueThreshold,
        string ThresholdSource);

    /// <summary>AllRecords: a CRM admin (the whole workspace); otherwise the caller's team (themselves, reports, department).</summary>
    public sealed record ExecutiveScope(bool AllRecords, int TeamSize);

    /// <summary>Open = not Closed Won / Closed Lost. Weighted = Amount × (Probability, else the stage's) / 100. WinRate = won / (won + lost) × 100.</summary>
    public sealed record ChannelPipeline(string Channel, int OpenCount, decimal OpenAmount, decimal WeightedAmount, int WonCount, decimal WonAmount,
        int LostCount, decimal LostAmount, double? WinRate);

    public sealed record PipelineSection(IReadOnlyList<ChannelPipeline> ByChannel, ChannelPipeline Totals);

    /// <summary>
    /// Conversations whose first inbound message is in the period. Eligible for the SLA: answered, or past due unanswered
    /// (one not yet due cannot be judged). Within SLA: answered at or before its due time. Speed to lead: leads created in
    /// the period, to their first outbound conversation reply or first logged task or meeting (0 when the touch came first).
    /// </summary>
    public sealed record SlaSection(int Conversations, int EligibleConversations, int AnsweredWithinSla, double? WithinSlaPercent,
        int AnsweredConversations, double? MedianFirstResponseMinutes, int Leads, int LeadsTouched, int LeadsAwaitingFirstTouch,
        double? MedianSpeedToLeadMinutes);

    public sealed record BreachedConversationItem(Guid ConversationId, string Customer, string? ChannelType, string? ChannelName, string Status,
        string? OwnerId, DateTime? FirstInboundAt, DateTime? FirstResponseDueAt, bool Answered, double MinutesOverdue);

    /// <summary>
    /// Kind StalledOpportunity: an open deal at or over the threshold with no task, meeting or conversation message (nor its
    /// creation) in StalledDays. Kind AwaitingReply: an open conversation, linked to such a deal, whose last message is the customer's.
    /// </summary>
    public sealed record HighValueItem(string Kind, Guid OpportunityId, string? OpportunityName, decimal Amount, string SourceChannel, string? OwnerId,
        DateTime LastActivityAt, double DaysSinceActivity, Guid? ConversationId, string? Customer);

    public sealed record ChannelAccountAlert(Guid Id, string Name, string ChannelType, string Status, string? LastError, DateTime? LastHealthCheckAt);

    public sealed record RiskSection(int BreachedConversationCount, IReadOnlyList<BreachedConversationItem> BreachedConversations,
        IReadOnlyList<HighValueItem> HighValue, IReadOnlyList<ChannelAccountAlert> ChannelAccounts);

    public sealed record ChannelVolume(string Channel, int Conversations, int Leads);

    /// <summary>Open and breached-open: now. Answered and the average first response: conversations of the period.</summary>
    public sealed record RepSnapshot(string UserId, string? Name, int OpenConversations, int BreachedOpenConversations, int AnsweredConversations,
        double? AverageFirstResponseMinutes);

    public sealed record SnapshotSection(IReadOnlyList<ChannelVolume> ByChannel, IReadOnlyList<RepSnapshot> Reps, int UnassignedOpenConversations);

    public sealed record ExecutiveSummaryView(DateTime GeneratedAt, ExecutiveSummaryFilters Filters, ExecutiveScope Scope, PipelineSection Pipeline,
        SlaSection Sla, RiskSection Risk, SnapshotSection Snapshot);

    /// <summary>The figures' arithmetic, kept apart so it can be checked on its own.</summary>
    public static class ExecutiveMath
    {
        /// <summary>The middle value (the mean of the two middle ones for an even count), to 0.1; null for none.</summary>
        public static double? Median(IEnumerable<double> values)
        {
            var sorted = values.OrderBy(v => v).ToList();
            if (sorted.Count == 0) return null;
            var middle = sorted.Count / 2;
            var median = sorted.Count % 2 == 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
            return Math.Round(median, 1);
        }

        public static double? Percent(int part, int whole) => whole == 0 ? null : Math.Round(100.0 * part / whole, 1);

        public static double? Average(IReadOnlyCollection<double> values) => values.Count == 0 ? null : Math.Round(values.Average(), 1);

        public static double Minutes(DateTime from, DateTime to) => Math.Round((to - from).TotalMinutes, 1);

        /// <summary>The probability a deal counts with: its own, else its stage's (the pipeline's rule).</summary>
        public static int Probability(int? own, string? stage) =>
            own is { } p ? Math.Clamp(p, 0, 100) : CRM.Leads.Features.ConvertToOpportunity.V1.LeadToOpportunityHandler.StageProbability(stage);
    }

    /// <summary>
    /// The Executive Command Center's figures, api/{tenant}/CRM/ExecutiveSummary/v1 (step B2). For managers (users with
    /// direct reports or a department they manage) and CRM admins; anyone else is 403 NotAManager. Every figure is over
    /// the records the caller's lists show (RecordVisibility: their team's, the whole workspace for an admin; unassigned
    /// conversations are everyone's, as in the inbox). Filters: from / to (a date alone means its whole day) apply to the
    /// period figures; ownerId (one of the caller's team) and channel (a SourceChannel) to everything.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ExecutiveSummary/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Staff)]
    public class ExecutiveSummaryEndpoint : ServiceControllerBase
    {
        /// <summary>The workspace setting (a module parameter of this name, a number) used when the query gives none.</summary>
        public const string ThresholdParameter = "HighValueThreshold";
        public const decimal DefaultHighValueThreshold = 10_000m;
        public const decimal MaxHighValueThreshold = 1_000_000_000_000m;
        /// <summary>A high-value deal with nothing logged for this long is stalled.</summary>
        public const int StalledDays = 14;
        /// <summary>How many items each risk list shows.</summary>
        public const int RiskListSize = 10;

        private readonly ApplicationDbContext _db;
        private readonly AuthDbContext _auth;
        private readonly IRecordVisibility _visibility;
        private readonly ICurrentTenantAndUserProvider _caller;
        private readonly IExecutiveSummaryCache _cache;

        /// <summary>Response header: HIT (a cached summary), MISS (computed and cached) or BYPASS (refresh=true: computed, cached).</summary>
        public const string CacheHeader = "X-Cache";

        public ExecutiveSummaryEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, AuthDbContext auth, IRecordVisibility visibility,
            ICurrentTenantAndUserProvider caller, IExecutiveSummaryCache cache, CRM.Ai.IAiProvider ai, ILogger<ExecutiveSummaryEndpoint> log) : base(logger)
        {
            _db = db;
            _auth = auth;
            _visibility = visibility;
            _caller = caller;
            _cache = cache;
            _ai = ai;
            _log = log;
        }

        private readonly CRM.Ai.IAiProvider _ai;
        private readonly ILogger<ExecutiveSummaryEndpoint> _log;

        /// <summary>
        /// The summary, from the short-lived cache when this caller asked for the same filters lately and nothing it reads
        /// has changed since (ExecutiveSummaryCache); <c>refresh=true</c> recomputes it. Access and the filters are always
        /// checked first.
        /// </summary>
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromQuery] DateTime? from, [FromQuery] DateTime? to,
            [FromQuery] string? ownerId, [FromQuery] string? channel, [FromQuery] decimal? highValueThreshold, [FromQuery] bool? refresh,
            CancellationToken ct)
        {
            var result = await SummaryAsync(from, to, ownerId, channel, highValueThreshold, refresh == true, ct);
            if (result.Status is { } status) HttpContext.Response.Headers[CacheHeader] = status;
            return result.View is { } view ? Results.Json(view) : result.Problem!;
        }

        /// <summary>
        /// POST ai/brief (step AI3): an AI-written brief of the summary for these filters, <c>{ headline, priorities[],
        /// riskWatch }</c>. The same access and filter checks as the summary (it is computed, or read from the cache, the
        /// same way); then the figures, aggregated and without names (<see cref="ExecutiveBriefContext"/>), go to the AI
        /// provider. 503 AiNotConfigured without one (before anything else), 429 past the per-user AI rate limit, 504 /
        /// 502 as for the other AI endpoints. Nothing is saved or audited; the log says only the outcome.
        /// </summary>
        [HttpPost("ai/brief")]
        [EnableRateLimiting(CRM.Ai.AiServiceCollectionExtensions.RateLimitPolicy)]
        public async System.Threading.Tasks.Task<IResult> Brief(string __tenant__, [FromBody] ExecutiveBriefBody? body, CancellationToken ct)
        {
            if (!_ai.IsConfigured) return CRM.Ai.AiResults.NotConfigured();
            var summary = await SummaryAsync(body?.From, body?.To, body?.OwnerId, body?.Channel, body?.HighValueThreshold, refresh: false, ct);
            if (summary.View is not { } view) return summary.Problem!;

            var answer = await _ai.CompleteJsonAsync(new CRM.Ai.AiPrompt(ExecutiveBriefContext.SystemPrompt, ExecutiveBriefContext.Render(view)), ct);
            _log.LogInformation("AI executive brief: {Outcome}", answer.Failure == CRM.Ai.AiFailure.None ? "ok" : answer.Failure.ToString());
            if (CRM.Ai.AiResults.ProblemFor(answer) is { } problem) return problem;

            var json = answer.Json!.Value;
            var headline = CRM.Ai.AiJson.Text(json, "headline") is { } h ? CRM.Ai.AiJson.Clip(CRM.Ai.AiJson.OneLine(h), ExecutiveBriefContext.HeadlineMaxLength) : null;
            var priorities = CRM.Ai.AiJson.Strings(json, "priorities")
                .Select(p => CRM.Ai.AiJson.Clip(CRM.Ai.AiJson.OneLine(p), ExecutiveBriefContext.PriorityMaxLength))
                .Where(p => p.Length > 0).Take(ExecutiveBriefContext.MaxPriorities).ToList();
            var riskWatch = CRM.Ai.AiJson.Text(json, "riskWatch") is { } r ? CRM.Ai.AiJson.Clip(CRM.Ai.AiJson.OneLine(r), ExecutiveBriefContext.RiskWatchMaxLength) : null;
            if (string.IsNullOrEmpty(headline) || priorities.Count == 0 || string.IsNullOrEmpty(riskWatch)) return CRM.Ai.AiResults.Invalid();
            return Results.Json(new ExecutiveBriefView(headline, priorities, riskWatch));
        }

        /// <summary>The summary for the filters (cached or computed), or the problem to answer with; Status is the cache header.</summary>
        private async System.Threading.Tasks.Task<(IResult? Problem, ExecutiveSummaryView? View, string? Status)> SummaryAsync(DateTime? from, DateTime? to,
            string? ownerId, string? channel, decimal? highValueThreshold, bool refresh, CancellationToken ct)
        {
            // ---- who may ask ----
            var visible = await _visibility.GetAsync(ct);
            if (visible.UserId is null)
            {
                return (Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Unauthorized", detail: "A signed-in user is required."), null, null);
            }
            var managesDepartment = Guid.TryParse(visible.UserId, out var userGuid)
                && await _db.Set<global::CRM.Department.Models.Department>().AsNoTracking().AnyAsync(d => d.ManagerUserId == userGuid, ct);
            if (!visible.All && visible.Reports.Count == 0 && !managesDepartment)
            {
                return (Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "NotAManager",
                    detail: "The executive summary is for managers (users with reports or a department) and workspace administrators."), null, null);
            }

            // ---- the filters ----
            var errors = new Dictionary<string, string[]>();
            if (from is { } f && to is { } t && f > t) errors["to"] = new[] { "To must not be before From." };
            var owner = string.IsNullOrWhiteSpace(ownerId) ? null : ownerId.Trim();
            if (owner is not null && (owner.Length > 250 || !VisibleOwners.IsRealUserId(owner))) errors["ownerId"] = new[] { "OwnerId must be a user id." };
            if (!SourceChannels.TryNormalize(channel, out var channelName)) errors["channel"] = new[] { SourceChannels.ValidationMessage.Replace("SourceChannel", "Channel") };
            if (highValueThreshold is < 0 or > MaxHighValueThreshold) errors["highValueThreshold"] = new[] { $"HighValueThreshold is 0 to {MaxHighValueThreshold:0}." };
            if (errors.Count > 0) return (Results.BadRequest(new ValidationProblemDetails(errors)), null, null);
            if (owner is not null && !visible.All && !visible.UserIds.Contains(owner, StringComparer.OrdinalIgnoreCase))
            {
                return (Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "NotYourTeam", detail: "You can only filter by yourself or a member of your team."), null, null);
            }
            // ---- the cache: this caller, these filters, the tenant's current generation ----
            var key = _cache.Key(_caller.GetCurrentTenantId() ?? string.Empty, visible.UserId, visible.All, from, to, owner, channelName, highValueThreshold);
            if (!refresh && _cache.TryGet(key, out var cached) && cached is not null) return (null, cached, "HIT");

            var (threshold, thresholdSource) = highValueThreshold is { } given ? (given, "query") : await WorkspaceThresholdAsync(ct);
            var start = from;
            // A date alone ("2026-11-30") means the whole day; a time is taken as given.
            DateTime? endExclusive = to is { } end ? (end.TimeOfDay == TimeSpan.Zero ? end.AddDays(1) : end.AddTicks(1)) : null;
            var conversationChannel = channelName is not null && Enum.TryParse<ChannelType>(channelName, out var parsedType) ? parsedType : (ChannelType?)null;
            var now = DateTime.UtcNow;

            // ---- the caller's records ----
            var stages = await _db.Set<CRM.Models.OpportunityStage>().AsNoTracking().Select(s => new { s.Id, s.Description }).ToListAsync(ct);
            var stageNames = stages.ToDictionary(s => s.Id, s => s.Description);
            var closedStageIds = stages.Where(s => PipelineStages.Of(s.Description) is "Closed Won" or "Closed Lost").Select(s => s.Id).ToList();

            var opportunities = _db.Set<CRM.Models.Opportunity>().AsNoTracking().VisibleTo(visible, o => o.OwnerId);
            var leads = _db.Set<CRM.Models.Lead>().AsNoTracking().VisibleTo(visible, l => l.OwnerId);
            var conversations = _db.Set<Conversation>().AsNoTracking().VisibleTo(visible, c => c.OwnerId, c => c.OwnerId == null);
            var channelAccounts = _db.Set<ChannelAccount>().AsNoTracking();
            if (owner is not null)
            {
                opportunities = opportunities.Where(o => o.OwnerId == owner);
                leads = leads.Where(l => l.OwnerId == owner);
                conversations = conversations.Where(c => c.OwnerId == owner);
            }
            if (channelName is not null)
            {
                opportunities = opportunities.Where(o => o.SourceChannel == channelName);
                leads = leads.Where(l => l.SourceChannel == channelName);
                // Only the conversation channels have conversations (Web, Manual, Unknown: none).
                channelAccounts = conversationChannel is { } type ? channelAccounts.Where(a => a.ChannelType == type) : channelAccounts.Where(a => false);
                var accountIds = channelAccounts.Select(a => a.Id);
                conversations = conversations.Where(c => accountIds.Contains(c.ChannelAccountId));
            }
            var openOpportunities = opportunities.Where(o => o.OpportunityStageId == null || !closedStageIds.Contains(o.OpportunityStageId.Value));

            var periodOpportunities = opportunities;
            if (start is { } s1) periodOpportunities = periodOpportunities.Where(o => (o.ClosedDate ?? o.ExpectedCloseDate ?? o.CreatedAt) >= s1);
            if (endExclusive is { } e1) periodOpportunities = periodOpportunities.Where(o => (o.ClosedDate ?? o.ExpectedCloseDate ?? o.CreatedAt) < e1);
            var periodLeads = leads;
            if (start is { } s2) periodLeads = periodLeads.Where(l => l.CreatedAt >= s2);
            if (endExclusive is { } e2) periodLeads = periodLeads.Where(l => l.CreatedAt < e2);
            var periodConversations = conversations;
            if (start is { } s3) periodConversations = periodConversations.Where(c => (c.FirstInboundAt ?? c.CreatedAt) >= s3);
            if (endExclusive is { } e3) periodConversations = periodConversations.Where(c => (c.FirstInboundAt ?? c.CreatedAt) < e3);

            var pipeline = await PipelineAsync(periodOpportunities, stageNames, ct);
            var sla = await SlaAsync(periodConversations, periodLeads, ct);
            var risk = await RiskAsync(conversations, openOpportunities, channelAccounts, threshold, now, ct);
            var (snapshot, teamSize) = await SnapshotAsync(visible, owner, conversations, periodConversations, periodLeads, ct);

            var view = new ExecutiveSummaryView(now,
                new ExecutiveSummaryFilters(from, to, owner, channelName, threshold, thresholdSource),
                new ExecutiveScope(visible.All, teamSize), pipeline, sla, risk, snapshot);
            _cache.Set(key, view);
            return (null, view, refresh ? "BYPASS" : "MISS");
        }

        // ---- the sections ----

        private async System.Threading.Tasks.Task<PipelineSection> PipelineAsync(IQueryable<CRM.Models.Opportunity> opportunities,
            IReadOnlyDictionary<Guid, string?> stageNames, CancellationToken ct)
        {
            var groups = await opportunities
                .GroupBy(o => new { o.SourceChannel, o.OpportunityStageId, o.Probability })
                .Select(g => new { g.Key.SourceChannel, g.Key.OpportunityStageId, g.Key.Probability, Count = g.Count(), Amount = g.Sum(o => o.Amount ?? 0) })
                .ToListAsync(ct);
            var rows = groups.Select(g =>
            {
                var stage = g.OpportunityStageId is { } id ? stageNames.GetValueOrDefault(id) : null;
                return new PipelineRow(g.SourceChannel, PipelineStages.Of(stage), stage, g.Probability, g.Count, g.Amount);
            }).ToList();

            static ChannelPipeline Sum(string channel, IEnumerable<PipelineRow> set)
            {
                var list = set.ToList();
                var open = list.Where(r => !r.IsWon && !r.IsLost).ToList();
                var won = list.Where(r => r.IsWon).ToList();
                var lost = list.Where(r => r.IsLost).ToList();
                int wonCount = won.Sum(r => r.Count), lostCount = lost.Sum(r => r.Count);
                return new ChannelPipeline(channel,
                    open.Sum(r => r.Count),
                    Math.Round(open.Sum(r => r.Amount), 2),
                    Math.Round(open.Sum(r => r.Amount * ExecutiveMath.Probability(r.Probability, r.StageName) / 100m), 2),
                    wonCount, Math.Round(won.Sum(r => r.Amount), 2),
                    lostCount, Math.Round(lost.Sum(r => r.Amount), 2),
                    ExecutiveMath.Percent(wonCount, wonCount + lostCount));
            }

            var byChannel = SourceChannels.All
                .Where(c => rows.Any(r => r.SourceChannel == c))
                .Select(c => Sum(c, rows.Where(r => r.SourceChannel == c)))
                .ToList();
            return new PipelineSection(byChannel, Sum("All", rows));
        }

        private async System.Threading.Tasks.Task<SlaSection> SlaAsync(IQueryable<Conversation> conversations, IQueryable<CRM.Models.Lead> leads,
            CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            var rows = await conversations.Select(c => new { c.FirstInboundAt, c.FirstResponseDueAt, c.FirstResponseAt }).ToListAsync(ct);
            var answered = rows.Where(r => r.FirstInboundAt is not null && r.FirstResponseAt is not null).ToList();
            var eligible = rows.Where(r => r.FirstResponseDueAt is not null && (r.FirstResponseAt is not null || r.FirstResponseDueAt < now)).ToList();
            var withinSla = eligible.Count(r => r.FirstResponseAt is { } at && at <= r.FirstResponseDueAt);

            // Speed to lead: the first outbound reply on a conversation linked to the lead, or its first task or meeting.
            var leadIds = leads.Select(l => l.Id);
            var created = await leads.Select(l => new { l.Id, l.CreatedAt }).ToListAsync(ct);
            var replies = await _db.Set<ConversationMessage>().AsNoTracking()
                .Where(m => m.Direction == MessageDirection.Outbound)
                .Join(_db.Set<Conversation>().AsNoTracking().Where(c => c.LeadId != null && leadIds.Contains(c.LeadId.Value)),
                    m => m.ConversationId, c => c.Id, (m, c) => new { LeadId = c.LeadId!.Value, m.CreatedAt })
                .GroupBy(x => x.LeadId).Select(g => new { LeadId = g.Key, At = g.Min(x => x.CreatedAt) }).ToListAsync(ct);
            var tasks = await _db.Set<CRM.Models.Task>().AsNoTracking().Where(x => x.LeadId != null && leadIds.Contains(x.LeadId.Value))
                .GroupBy(x => x.LeadId!.Value).Select(g => new { LeadId = g.Key, At = g.Min(x => x.CreatedAt) }).ToListAsync(ct);
            var meetings = await _db.Set<CRM.Models.Activity>().AsNoTracking().Where(x => x.LeadId != null && leadIds.Contains(x.LeadId.Value))
                .GroupBy(x => x.LeadId!.Value).Select(g => new { LeadId = g.Key, At = g.Min(x => x.CreatedAt) }).ToListAsync(ct);
            var firstTouch = replies.Concat(tasks).Concat(meetings)
                .GroupBy(x => x.LeadId).ToDictionary(g => g.Key, g => g.Min(x => x.At));
            var speeds = created.Where(l => firstTouch.ContainsKey(l.Id))
                .Select(l => Math.Max(0, ExecutiveMath.Minutes(l.CreatedAt, firstTouch[l.Id]))).ToList();

            return new SlaSection(rows.Count, eligible.Count, withinSla, ExecutiveMath.Percent(withinSla, eligible.Count), answered.Count,
                ExecutiveMath.Median(answered.Select(r => Math.Max(0, ExecutiveMath.Minutes(r.FirstInboundAt!.Value, r.FirstResponseAt!.Value)))),
                created.Count, speeds.Count, created.Count - speeds.Count, ExecutiveMath.Median(speeds));
        }

        private async System.Threading.Tasks.Task<RiskSection> RiskAsync(IQueryable<Conversation> conversations, IQueryable<CRM.Models.Opportunity> openOpportunities,
            IQueryable<ChannelAccount> channelAccounts, decimal threshold, DateTime now, CancellationToken ct)
        {
            var accounts = await _db.Set<ChannelAccount>().AsNoTracking().Select(a => new { a.Id, a.Name, a.ChannelType }).ToDictionaryAsync(a => a.Id, ct);

            // Breached and not closed: the longest overdue first.
            var breachedQuery = conversations.Where(c => c.IsSlaBreached && c.Status != ConversationStatus.Closed);
            var breachedCount = await breachedQuery.CountAsync(ct);
            var breached = (await breachedQuery.OrderBy(c => c.FirstResponseDueAt).ThenBy(c => c.Id).Take(RiskListSize).ToListAsync(ct))
                .Select(c =>
                {
                    accounts.TryGetValue(c.ChannelAccountId, out var account);
                    var due = c.FirstResponseDueAt;
                    var overdue = due is { } d ? Math.Max(0, ExecutiveMath.Minutes(d, c.FirstResponseAt ?? now)) : 0;
                    return new BreachedConversationItem(c.Id, Customer(c), account?.ChannelType.ToString(), account?.Name, c.Status.ToString(), c.OwnerId,
                        c.FirstInboundAt, due, c.FirstResponseAt is not null, overdue);
                }).ToList();

            // High-value deals with nothing logged lately, and high-value deals whose customer is waiting on a conversation.
            var bigDeals = openOpportunities.Where(o => o.Amount != null && o.Amount >= threshold);
            var stalledSince = now.AddDays(-StalledDays);
            var deals = await bigDeals.Select(o => new
            {
                o.Id, o.Name, o.Description, Amount = o.Amount!.Value, o.SourceChannel, o.OwnerId, o.CreatedAt,
                LastTask = _db.Set<CRM.Models.Task>().Where(t => t.OpportunityId == o.Id).Max(t => (DateTime?)t.CreatedAt),
                LastMeeting = _db.Set<CRM.Models.Activity>().Where(a => a.OpportunityId == o.Id).Max(a => (DateTime?)a.CreatedAt),
                LastMessage = _db.Set<ConversationMessage>()
                    .Where(m => _db.Set<Conversation>().Any(c => c.Id == m.ConversationId && c.OpportunityId == o.Id)).Max(m => (DateTime?)m.CreatedAt),
            }).ToListAsync(ct);
            var stalled = deals
                .Select(d => new { Deal = d, Last = new[] { d.CreatedAt, d.LastTask ?? DateTime.MinValue, d.LastMeeting ?? DateTime.MinValue, d.LastMessage ?? DateTime.MinValue }.Max() })
                .Where(x => x.Last < stalledSince)
                .OrderByDescending(x => x.Deal.Amount).ThenBy(x => x.Last).Take(RiskListSize)
                .Select(x => new HighValueItem("StalledOpportunity", x.Deal.Id, x.Deal.Name ?? x.Deal.Description, Math.Round(x.Deal.Amount, 2), x.Deal.SourceChannel,
                    x.Deal.OwnerId, x.Last, Math.Round((now - x.Last).TotalDays, 1), null, null))
                .ToList();

            var bigDealIds = bigDeals.Select(o => o.Id);
            var waiting = await conversations
                .Where(c => c.Status != ConversationStatus.Closed && c.OpportunityId != null && bigDealIds.Contains(c.OpportunityId.Value))
                .Select(c => new
                {
                    Conversation = c,
                    Last = _db.Set<ConversationMessage>().Where(m => m.ConversationId == c.Id)
                        .OrderByDescending(m => m.CreatedAt).ThenByDescending(m => m.Id).Select(m => new { m.Direction, m.CreatedAt }).FirstOrDefault(),
                })
                .ToListAsync(ct);
            var dealById = deals.ToDictionary(d => d.Id);
            var awaiting = waiting
                .Where(w => w.Last is not null && w.Last.Direction == MessageDirection.Inbound && dealById.ContainsKey(w.Conversation.OpportunityId!.Value))
                .Select(w => new { w.Conversation, w.Last!.CreatedAt, Deal = dealById[w.Conversation.OpportunityId!.Value] })
                .OrderByDescending(x => x.Deal.Amount).ThenBy(x => x.CreatedAt).Take(RiskListSize)
                .Select(x => new HighValueItem("AwaitingReply", x.Deal.Id, x.Deal.Name ?? x.Deal.Description, Math.Round(x.Deal.Amount, 2), x.Deal.SourceChannel,
                    x.Conversation.OwnerId ?? x.Deal.OwnerId, x.CreatedAt, Math.Round((now - x.CreatedAt).TotalDays, 1), x.Conversation.Id, Customer(x.Conversation)))
                .ToList();

            var alerts = await channelAccounts
                .Where(a => a.Status == ChannelAccountStatus.Disconnected || a.Status == ChannelAccountStatus.Error)
                .OrderBy(a => a.Status == ChannelAccountStatus.Error ? 0 : 1).ThenBy(a => a.Name)
                .Select(a => new { a.Id, a.Name, a.ChannelType, a.Status, a.LastError, a.LastHealthCheckAt })
                .ToListAsync(ct);

            return new RiskSection(breachedCount, breached, awaiting.Concat(stalled).ToList(),
                alerts.Select(a => new ChannelAccountAlert(a.Id, a.Name, a.ChannelType.ToString(), a.Status.ToString(), a.LastError, a.LastHealthCheckAt)).ToList());
        }

        private async System.Threading.Tasks.Task<(SnapshotSection, int)> SnapshotAsync(VisibleOwners visible, string? owner, IQueryable<Conversation> conversations,
            IQueryable<Conversation> periodConversations, IQueryable<CRM.Models.Lead> periodLeads, CancellationToken ct)
        {
            // Volume per channel in the period: conversations by their channel account's type, leads by their SourceChannel.
            var conversationVolume = await periodConversations
                .Join(_db.Set<ChannelAccount>().AsNoTracking(), c => c.ChannelAccountId, a => a.Id, (c, a) => a.ChannelType)
                .GroupBy(t => t).Select(g => new { Type = g.Key, Count = g.Count() }).ToListAsync(ct);
            var leadVolume = await periodLeads.GroupBy(l => l.SourceChannel).Select(g => new { Channel = g.Key, Count = g.Count() }).ToListAsync(ct);
            var byChannel = SourceChannels.All
                .Select(c => new ChannelVolume(c,
                    conversationVolume.Where(v => v.Type.ToString() == c).Sum(v => v.Count),
                    leadVolume.Where(v => v.Channel == c).Sum(v => v.Count)))
                .Where(v => v.Conversations > 0 || v.Leads > 0)
                .ToList();

            // Per rep: the team (an admin: the workspace's staff), and whoever owns a visible conversation.
            var open = await conversations.Where(c => c.Status != ConversationStatus.Closed)
                .GroupBy(c => c.OwnerId)
                .Select(g => new { OwnerId = g.Key, Open = g.Count(), Breached = g.Count(c => c.IsSlaBreached) })
                .ToListAsync(ct);
            var responses = await periodConversations.Where(c => c.OwnerId != null && c.FirstInboundAt != null && c.FirstResponseAt != null)
                .Select(c => new { c.OwnerId, c.FirstInboundAt, c.FirstResponseAt }).ToListAsync(ct);

            var tenantId = _caller.GetCurrentTenantId() ?? string.Empty;
            List<string> team;
            if (owner is not null) team = new List<string> { owner };
            else if (visible.All)
            {
                team = await _auth.Users.AsNoTracking().Where(u => u.TenantId == tenantId && u.UserType == UserType.InternalStaff)
                    .Select(u => u.Id).ToListAsync(ct);
            }
            else team = visible.UserIds.ToList();
            var members = team
                .Concat(open.Where(o => o.OwnerId != null).Select(o => o.OwnerId!))
                .Concat(responses.Select(r => r.OwnerId!))
                .Where(VisibleOwners.IsRealUserId)
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            var names = await _auth.Users.AsNoTracking().Where(u => u.TenantId == tenantId && members.Contains(u.Id))
                .Select(u => new { u.Id, Name = u.DisplayName ?? u.Email }).ToDictionaryAsync(u => u.Id, u => u.Name, StringComparer.OrdinalIgnoreCase, ct);

            var reps = members.Select(id =>
                {
                    var mine = open.Where(o => string.Equals(o.OwnerId, id, StringComparison.OrdinalIgnoreCase)).ToList();
                    var times = responses.Where(r => string.Equals(r.OwnerId, id, StringComparison.OrdinalIgnoreCase))
                        .Select(r => Math.Max(0, ExecutiveMath.Minutes(r.FirstInboundAt!.Value, r.FirstResponseAt!.Value))).ToList();
                    return new RepSnapshot(id, names.GetValueOrDefault(id), mine.Sum(o => o.Open), mine.Sum(o => o.Breached), times.Count, ExecutiveMath.Average(times));
                })
                .OrderByDescending(r => r.BreachedOpenConversations).ThenByDescending(r => r.OpenConversations).ThenBy(r => r.Name ?? r.UserId)
                .ToList();
            var unassigned = owner is null ? open.Where(o => o.OwnerId == null).Sum(o => o.Open) : 0;
            return (new SnapshotSection(byChannel, reps, unassigned), visible.All ? team.Count : visible.UserIds.Count);
        }

        // ---- helpers ----

        /// <summary>One (channel, stage, probability) group of opportunities; Stage in the pipeline's vocabulary.</summary>
        private sealed record PipelineRow(string SourceChannel, string Stage, string? StageName, int? Probability, int Count, decimal Amount)
        {
            public bool IsWon => Stage == "Closed Won";
            public bool IsLost => Stage == "Closed Lost";
        }

        /// <summary>The workspace's HighValueThreshold module parameter (a number ≥ 0), else the default.</summary>
        private async System.Threading.Tasks.Task<(decimal, string)> WorkspaceThresholdAsync(CancellationToken ct)
        {
            var value = await _db.Set<CRM.ModuleParameters.Models.ModuleParameter>().AsNoTracking()
                .Where(p => p.Name == ThresholdParameter).Select(p => p.Value).FirstOrDefaultAsync(ct);
            return decimal.TryParse(value?.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed) && parsed is >= 0 and <= MaxHighValueThreshold
                ? (parsed, "workspace")
                : (DefaultHighValueThreshold, "default");
        }

        private static string Customer(Conversation c) => string.IsNullOrWhiteSpace(c.CustomerDisplayName) ? c.CustomerHandle : c.CustomerDisplayName;
    }
}
