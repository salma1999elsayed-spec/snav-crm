using System.Text.Json;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.CustomFields;
using CRM.Data;
using CRM.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CRM.Workflows
{
    /// <summary>A rule to create, or (PUT) the fields to change: null keeps a field as it is.</summary>
    public sealed record WorkflowRuleBody(string? Name, bool? IsEnabled, string? Trigger, List<WorkflowCondition?>? Conditions, string? Action,
        JsonElement? ActionConfig, int? ExecutionOrder);

    public sealed record WorkflowRuleView(Guid Id, string Name, bool IsEnabled, string Trigger, IReadOnlyList<WorkflowCondition> Conditions,
        string Action, JsonElement ActionConfig, int ExecutionOrder, DateTime CreatedAt, DateTime? LastRunAt, string? LastRunStatus);

    /// <summary>The rules, and whether the caller may change them (CRM.Admin) or only read them (a manager).</summary>
    public sealed record WorkflowRuleList(IReadOnlyList<WorkflowRuleView> Items, bool CanEdit);

    public sealed record WorkflowLogView(Guid Id, Guid RuleId, string RuleName, string Trigger, string Action, string EntityType, Guid EntityId,
        string Status, string Summary, DateTime CreatedAt);

    public sealed record WorkflowAssigneeView(string Id, string? DisplayName, string? Email);

    /// <summary>
    /// Workflow automation rules, api/{tenant}/CRM/Workflows/v1 (step WF1). Reading (rules, recent runs, the users rules
    /// can assign to) is for workspace admins (CRM.Admin) and managers (users with reports or a department they
    /// manage); anyone else gets 403 NotAManager. Creating, changing and deleting rules is for admins only (policy
    /// Admin: other staff 403, API keys and no token 401). The context's tenant filter limits everything to the URL's
    /// workspace: another workspace's rule is a 404.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Workflows/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Staff)]
    public class WorkflowsEndpoint : ServiceControllerBase
    {
        public const int MaxRulesPerWorkspace = 100;
        public const int DefaultLogTake = 50;
        public const int MaxLogTake = 200;
        public const int MaxExecutionOrder = 100_000;

        private readonly ApplicationDbContext _db;
        private readonly AuthDbContext _authDb;
        private readonly IRecordVisibility _visibility;
        private readonly ICurrentTenantAndUserProvider _caller;

        public WorkflowsEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, AuthDbContext authDb, IRecordVisibility visibility,
            ICurrentTenantAndUserProvider caller) : base(logger)
        {
            _db = db;
            _authDb = authDb;
            _visibility = visibility;
            _caller = caller;
        }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, CancellationToken ct)
        {
            var (problem, admin) = await ReaderAsync(ct);
            if (problem is not null) return problem;
            var rules = await _db.Set<WorkflowRule>().AsNoTracking()
                .OrderBy(r => r.Trigger).ThenBy(r => r.ExecutionOrder).ThenBy(r => r.CreatedAt).ThenBy(r => r.Id)
                .ToListAsync(ct);
            return Results.Json(new WorkflowRuleList(await ViewsAsync(rules, ct), admin));
        }

        [HttpGet("{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, Guid id, CancellationToken ct)
        {
            var (problem, _) = await ReaderAsync(ct);
            if (problem is not null) return problem;
            return await _db.Set<WorkflowRule>().AsNoTracking().FirstOrDefaultAsync(r => r.Id == id, ct) is { } rule
                ? Results.Json((await ViewsAsync(new[] { rule }, ct))[0])
                : NotFound(id);
        }

        /// <summary>Recent runs, newest first: <c>?ruleId=&amp;status=Succeeded|Skipped|Failed&amp;take=50</c> (at most 200).</summary>
        [HttpGet("logs")]
        public async System.Threading.Tasks.Task<IResult> Logs(string __tenant__, [FromQuery] Guid? ruleId, [FromQuery] string? status,
            [FromQuery] int? take, CancellationToken ct)
        {
            var (problem, _) = await ReaderAsync(ct);
            if (problem is not null) return problem;
            var errors = new Dictionary<string, string[]>();
            WorkflowRunStatus? parsedStatus = null;
            if (!string.IsNullOrWhiteSpace(status))
            {
                if (CustomFieldRules.TryParse<WorkflowRunStatus>(status, out var s)) parsedStatus = s;
                else errors["status"] = new[] { $"Status must be one of: {CustomFieldRules.Names<WorkflowRunStatus>()}." };
            }
            var count = take ?? DefaultLogTake;
            if (count is < 1 or > MaxLogTake) errors["take"] = new[] { $"Take is 1 to {MaxLogTake}." };
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            var query = _db.Set<WorkflowExecutionLog>().AsNoTracking();
            if (ruleId is { } rid) query = query.Where(l => l.RuleId == rid);
            if (parsedStatus is { } ps) query = query.Where(l => l.Status == ps);
            var rows = await query.OrderByDescending(l => l.CreatedAt).ThenByDescending(l => l.Id).Take(count).ToListAsync(ct);
            return Results.Json(rows.Select(l => new WorkflowLogView(l.Id, l.RuleId, l.RuleName, l.Trigger.ToString(), l.Action.ToString(),
                l.EntityType, l.EntityId, l.Status.ToString(), l.Summary, l.CreatedAt)).ToList());
        }

        /// <summary>The users rules can assign to: the workspace's active staff (confirmed e-mail, not locked out).</summary>
        [HttpGet("assignees")]
        public async System.Threading.Tasks.Task<IResult> Assignees(string __tenant__, CancellationToken ct)
        {
            var (problem, _) = await ReaderAsync(ct);
            if (problem is not null) return problem;
            var users = await WorkflowStaff.ActiveQuery(_authDb, Tenant())
                .Select(u => new WorkflowAssigneeView(u.Id, u.DisplayName, u.Email)).ToListAsync(ct);
            return Results.Json(users.OrderBy(u => u.DisplayName ?? u.Email ?? u.Id, StringComparer.OrdinalIgnoreCase).ToList());
        }

        [HttpPost]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] WorkflowRuleBody? body, CancellationToken ct)
        {
            body ??= new WorkflowRuleBody(null, null, null, null, null, null, null);
            var errors = new Dictionary<string, string[]>();
            var name = CheckName(body.Name, errors);
            var trigger = Parse<WorkflowTrigger>(body.Trigger, "trigger", errors);
            var action = Parse<WorkflowAction>(body.Action, "action", errors);
            var (conditions, config) = await CheckRuleAsync(trigger, action, body.Conditions, body.ActionConfig, errors, ct);
            CheckOrder(body.ExecutionOrder, errors);
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            if (await _db.Set<WorkflowRule>().CountAsync(ct) >= MaxRulesPerWorkspace)
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "LimitReached",
                    detail: $"A workspace has at most {MaxRulesPerWorkspace} workflow rules. Delete one first.");
            }
            var order = body.ExecutionOrder ?? ((await _db.Set<WorkflowRule>().Where(r => r.Trigger == trigger!.Value)
                .MaxAsync(r => (int?)r.ExecutionOrder, ct) ?? 0) + 10);
            var rule = new WorkflowRule
            {
                Id = Guid.NewGuid(),
                Name = name!,
                IsEnabled = body.IsEnabled ?? true,
                Trigger = trigger!.Value,
                Action = action!.Value,
                Conditions = WorkflowDefinitions.Serialize(conditions!),
                ActionConfig = WorkflowDefinitions.SerializeConfig(config!),
                ExecutionOrder = Math.Min(order, MaxExecutionOrder),
            };
            _db.Add(rule);
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Workflow rule {RuleId} ({Trigger} → {Action}) created by {UserId}", rule.Id, rule.Trigger, rule.Action,
                _caller.GetCurrentUserId());
            return Results.Json((await ViewsAsync(new[] { rule }, ct))[0], statusCode: StatusCodes.Status201Created);
        }

        /// <summary>Changes what is sent. Changing the trigger or the action checks the conditions and configuration again.</summary>
        [HttpPut("{id:guid}")]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, Guid id, [FromBody] WorkflowRuleBody? body, CancellationToken ct)
        {
            if (await _db.Set<WorkflowRule>().FirstOrDefaultAsync(r => r.Id == id, ct) is not { } rule) return NotFound(id);
            body ??= new WorkflowRuleBody(null, null, null, null, null, null, null);
            var errors = new Dictionary<string, string[]>();
            var name = body.Name is null ? rule.Name : CheckName(body.Name, errors);
            var trigger = body.Trigger is null ? rule.Trigger : Parse<WorkflowTrigger>(body.Trigger, "trigger", errors);
            var action = body.Action is null ? rule.Action : Parse<WorkflowAction>(body.Action, "action", errors);
            CheckOrder(body.ExecutionOrder, errors);

            var ruleChanged = body.Trigger is not null || body.Action is not null || body.Conditions is not null || body.ActionConfig is not null;
            IReadOnlyList<WorkflowCondition>? conditions = null;
            object? config = null;
            if (ruleChanged && errors.Count == 0)
            {
                // What is not sent is taken from the rule as stored, then everything is checked together.
                var storedConditions = body.Conditions ?? WorkflowDefinitions.ParseConditions(rule.Conditions).Cast<WorkflowCondition?>().ToList();
                JsonElement? storedConfig = body.ActionConfig;
                if (storedConfig is null)
                {
                    if (action != rule.Action) errors["actionConfig"] = new[] { "A new action needs its actionConfig." };
                    else storedConfig = JsonDocument.Parse(rule.ActionConfig).RootElement.Clone();
                }
                if (errors.Count == 0) (conditions, config) = await CheckRuleAsync(trigger, action, storedConditions, storedConfig, errors, ct);
            }
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            rule.Name = name!;
            if (body.IsEnabled is { } enabled) rule.IsEnabled = enabled;
            if (body.ExecutionOrder is { } order) rule.ExecutionOrder = order;
            if (ruleChanged)
            {
                rule.Trigger = trigger!.Value;
                rule.Action = action!.Value;
                rule.Conditions = WorkflowDefinitions.Serialize(conditions!);
                var newConfig = WorkflowDefinitions.SerializeConfig(config!);
                if (newConfig != rule.ActionConfig)
                {
                    rule.ActionConfig = newConfig;
                    rule.LastAssignedUserId = null; // a new round robin starts from the first user
                }
            }
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Workflow rule {RuleId} updated by {UserId}", rule.Id, _caller.GetCurrentUserId());
            return Results.Json((await ViewsAsync(new[] { rule }, ct))[0]);
        }

        /// <summary>Deletes the rule; its runs stay in the log (with the rule's name).</summary>
        [HttpDelete("{id:guid}")]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await _db.Set<WorkflowRule>().FirstOrDefaultAsync(r => r.Id == id, ct) is not { } rule) return NotFound(id);
            _db.Remove(rule);
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Workflow rule {RuleId} deleted by {UserId}", id, _caller.GetCurrentUserId());
            return Results.NoContent();
        }

        // ---- helpers ----

        /// <summary>A problem for a caller who may not read rules, and whether the caller may change them.</summary>
        private async System.Threading.Tasks.Task<(IResult? Problem, bool Admin)> ReaderAsync(CancellationToken ct)
        {
            var visible = await _visibility.GetAsync(ct);
            if (visible.UserId is null)
            {
                return (Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Unauthorized", detail: "A signed-in user is required."), false);
            }
            if (visible.All) return (null, true);
            var managesDepartment = Guid.TryParse(visible.UserId, out var userGuid)
                && await _db.Set<global::CRM.Department.Models.Department>().AsNoTracking().AnyAsync(d => d.ManagerUserId == userGuid, ct);
            if (visible.Reports.Count == 0 && !managesDepartment)
            {
                return (Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "NotAManager",
                    detail: "Workflow rules are for workspace administrators (to change) and managers (to view)."), false);
            }
            return (null, false);
        }

        private async System.Threading.Tasks.Task<(IReadOnlyList<WorkflowCondition>? Conditions, object? Config)> CheckRuleAsync(
            WorkflowTrigger? trigger, WorkflowAction? action, IReadOnlyList<WorkflowCondition?>? conditions, JsonElement? config,
            Dictionary<string, string[]> errors, CancellationToken ct)
        {
            if (trigger is not { } t || action is not { } a) return (null, null);
            if (!WorkflowDefinitions.Allows(t, a))
            {
                errors["action"] = new[] { $"{a} needs a conversation: use it with {WorkflowTrigger.InboundMessageReceived}." };
                return (null, null);
            }
            var checkedConditions = WorkflowDefinitions.CheckConditions(t, conditions, errors);
            var checkedConfig = WorkflowDefinitions.CheckConfig(a, config, errors);
            if (checkedConfig is not null)
            {
                var ids = WorkflowDefinitions.UserIdsOf(checkedConfig);
                if (ids.Count > 0)
                {
                    var active = await WorkflowStaff.ActiveQuery(_authDb, Tenant()).Where(u => ids.Contains(u.Id)).Select(u => u.Id).ToListAsync(ct);
                    var missing = ids.Where(i => !active.Contains(i, StringComparer.OrdinalIgnoreCase)).ToList();
                    if (missing.Count > 0)
                    {
                        var key = checkedConfig is AssignOwnerConfig { Mode: AssignMode.RoundRobin } ? "actionConfig.userIds" : "actionConfig.userId";
                        errors[key] = new[] { $"Not an active staff user of this workspace: {string.Join(", ", missing)}." };
                    }
                }
            }
            return (checkedConditions, checkedConfig);
        }

        private static string? CheckName(string? name, Dictionary<string, string[]> errors)
        {
            var trimmed = name?.Trim();
            if (string.IsNullOrEmpty(trimmed) || trimmed.Length > WorkflowRule.NameMaxLength)
            {
                errors["name"] = new[] { $"A name is required (at most {WorkflowRule.NameMaxLength} characters)." };
                return null;
            }
            return trimmed;
        }

        private static void CheckOrder(int? order, Dictionary<string, string[]> errors)
        {
            if (order is < 0 or > MaxExecutionOrder) errors["executionOrder"] = new[] { $"ExecutionOrder is 0 to {MaxExecutionOrder}." };
        }

        private static T? Parse<T>(string? value, string key, Dictionary<string, string[]> errors) where T : struct, Enum
        {
            if (CustomFieldRules.TryParse<T>(value, out var parsed)) return parsed;
            errors[key] = new[] { $"{char.ToUpperInvariant(key[0])}{key[1..]} must be one of: {CustomFieldRules.Names<T>()}." };
            return null;
        }

        private string Tenant() => _caller.GetCurrentTenantId() ?? string.Empty;

        private async System.Threading.Tasks.Task<IReadOnlyList<WorkflowRuleView>> ViewsAsync(IReadOnlyList<WorkflowRule> rules, CancellationToken ct)
        {
            var ids = rules.Select(r => r.Id).ToList();
            var lastRuns = (await _db.Set<WorkflowExecutionLog>().AsNoTracking()
                    .Where(l => ids.Contains(l.RuleId))
                    .GroupBy(l => l.RuleId)
                    .Select(g => g.OrderByDescending(l => l.CreatedAt).Select(l => new { l.RuleId, l.CreatedAt, l.Status }).First())
                    .ToListAsync(ct))
                .ToDictionary(l => l.RuleId);
            return rules.Select(r =>
            {
                IReadOnlyList<WorkflowCondition> conditions;
                JsonElement config;
                try { conditions = WorkflowDefinitions.ParseConditions(r.Conditions); }
                catch (JsonException) { conditions = Array.Empty<WorkflowCondition>(); }
                try { config = JsonDocument.Parse(r.ActionConfig).RootElement.Clone(); }
                catch (JsonException) { config = JsonDocument.Parse("{}").RootElement.Clone(); }
                var last = lastRuns.GetValueOrDefault(r.Id);
                return new WorkflowRuleView(r.Id, r.Name, r.IsEnabled, r.Trigger.ToString(), conditions, r.Action.ToString(), config,
                    r.ExecutionOrder, r.CreatedAt, last?.CreatedAt, last?.Status.ToString());
            }).ToList();
        }

        private static IResult NotFound(Guid id) =>
            Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: $"Workflow rule {id} was not found.");
    }
}
