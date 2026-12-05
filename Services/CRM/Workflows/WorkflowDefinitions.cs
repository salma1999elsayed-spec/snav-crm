using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using CRM.Conversations;
using CRM.CustomFields;

namespace CRM.Workflows
{
    /// <summary>One condition: <c>{ field, operator, value }</c> (value is left out by isEmpty, isNotEmpty, isTrue, isFalse).</summary>
    public sealed record WorkflowCondition(string Field, string Operator, string? Value);

    public enum AssignMode
    {
        Specific,
        RoundRobin,
    }

    public enum TaskAssignee
    {
        /// <summary>The lead's / conversation's owner when the task is created (after earlier rules assigned it); none: unassigned.</summary>
        RecordOwner,
        Specific,
    }

    public enum DueUnit
    {
        Hours,
        Days,
    }

    /// <summary>
    /// AssignOwner: <c>{ mode: Specific|RoundRobin, userId?, userIds?, onlyIfUnassigned? }</c>. Round robin goes through
    /// <see cref="UserIds"/> (empty: every active staff user of the workspace) in id order. A conversation that already
    /// has an owner is left alone unless <see cref="OnlyIfUnassigned"/> is false; a lead is assigned once per event
    /// (the first matching AssignOwner rule).
    /// </summary>
    public sealed record AssignOwnerConfig(AssignMode Mode, string? UserId, IReadOnlyList<string> UserIds, bool OnlyIfUnassigned);

    /// <summary>CreateFollowUpTask: <c>{ subject, dueIn, dueUnit: Hours|Days, assignTo: RecordOwner|Specific, userId? }</c>.</summary>
    public sealed record FollowUpTaskConfig(string Subject, int DueIn, DueUnit DueUnit, TaskAssignee AssignTo, string? UserId);

    /// <summary>SendAutoReply: <c>{ text, cooldownMinutes }</c>: at most one reply of this rule per conversation per cooldown.</summary>
    public sealed record AutoReplyConfig(string Text, int CooldownMinutes);

    /// <summary>What a rule's conditions are checked against (one value per field of its trigger).</summary>
    public sealed class WorkflowFacts
    {
        private readonly Dictionary<string, object?> _values = new(StringComparer.OrdinalIgnoreCase);

        public WorkflowFacts Set(string field, object? value)
        {
            _values[field] = value;
            return this;
        }

        public object? Get(string field) => _values.GetValueOrDefault(field);
    }

    /// <summary>
    /// The rule language: which fields each trigger offers, which operators each kind of field takes, the action
    /// configurations, their validation (API) and evaluation (engine). Stored JSON is always the normalized form written
    /// here (camelCase, canonical names), so what runs is exactly what was validated.
    /// </summary>
    public static class WorkflowDefinitions
    {
        public const int MaxConditions = 10;
        public const int ConditionValueMaxLength = 200;
        public const int TaskSubjectMaxLength = 200;
        public const int MaxDueHours = 24 * 365;
        public const int MaxDueDays = 365;
        /// <summary>Instagram's limit, the smallest of every channel: the reply fits wherever it is sent.</summary>
        public const int AutoReplyMaxLength = 1000;
        public const int DefaultCooldownMinutes = 24 * 60;
        public const int MaxCooldownMinutes = 7 * 24 * 60;
        public const int MaxRoundRobinUsers = 50;

        public enum FieldKind
        {
            Text,
            Number,
            Flag,
        }

        public static readonly IReadOnlyDictionary<WorkflowTrigger, IReadOnlyDictionary<string, FieldKind>> Fields =
            new Dictionary<WorkflowTrigger, IReadOnlyDictionary<string, FieldKind>>
            {
                [WorkflowTrigger.LeadCreated] = new Dictionary<string, FieldKind>(StringComparer.OrdinalIgnoreCase)
                {
                    ["sourceChannel"] = FieldKind.Text, ["company"] = FieldKind.Text, ["title"] = FieldKind.Text,
                    ["industry"] = FieldKind.Text, ["country"] = FieldKind.Text, ["city"] = FieldKind.Text,
                    ["email"] = FieldKind.Text, ["amount"] = FieldKind.Number,
                },
                [WorkflowTrigger.InboundMessageReceived] = new Dictionary<string, FieldKind>(StringComparer.OrdinalIgnoreCase)
                {
                    ["channelType"] = FieldKind.Text, ["channelAccountId"] = FieldKind.Text, ["messageText"] = FieldKind.Text,
                    ["isNewConversation"] = FieldKind.Flag, ["isAssigned"] = FieldKind.Flag, ["isLinked"] = FieldKind.Flag,
                },
            };

        public static readonly IReadOnlyDictionary<FieldKind, string[]> Operators = new Dictionary<FieldKind, string[]>
        {
            [FieldKind.Text] = new[] { "equals", "notEquals", "contains", "startsWith", "isEmpty", "isNotEmpty" },
            [FieldKind.Number] = new[] { "equals", "notEquals", "greaterThan", "lessThan", "isEmpty", "isNotEmpty" },
            [FieldKind.Flag] = new[] { "isTrue", "isFalse" },
        };

        private static readonly HashSet<string> NoValue = new(StringComparer.OrdinalIgnoreCase) { "isEmpty", "isNotEmpty", "isTrue", "isFalse" };

        /// <summary>The actions each trigger may run (an automated reply needs a conversation).</summary>
        public static bool Allows(WorkflowTrigger trigger, WorkflowAction action) =>
            action != WorkflowAction.SendAutoReply || trigger == WorkflowTrigger.InboundMessageReceived;

        public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
        {
            Converters = { new JsonStringEnumConverter() },
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
            Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        };

        // ---- conditions ----

        /// <summary>Validated, canonical conditions (field and operator spelled as listed, values trimmed); errors by key.</summary>
        public static IReadOnlyList<WorkflowCondition> CheckConditions(WorkflowTrigger trigger, IReadOnlyList<WorkflowCondition?>? conditions,
            Dictionary<string, string[]> errors)
        {
            var result = new List<WorkflowCondition>();
            if (conditions is null) return result;
            if (conditions.Count > MaxConditions)
            {
                errors["conditions"] = new[] { $"At most {MaxConditions} conditions." };
                return result;
            }
            var fields = Fields[trigger];
            for (var i = 0; i < conditions.Count; i++)
            {
                var key = $"conditions[{i}]";
                var condition = conditions[i];
                var field = fields.Keys.FirstOrDefault(f => string.Equals(f, condition?.Field?.Trim(), StringComparison.OrdinalIgnoreCase));
                if (condition is null || field is null)
                {
                    errors[$"{key}.field"] = new[] { $"Field must be one of: {string.Join(", ", fields.Keys)} (for {trigger})." };
                    continue;
                }
                var kind = fields[field];
                var op = Operators[kind].FirstOrDefault(o => string.Equals(o, condition.Operator?.Trim(), StringComparison.OrdinalIgnoreCase));
                if (op is null)
                {
                    errors[$"{key}.operator"] = new[] { $"Operator for {field} must be one of: {string.Join(", ", Operators[kind])}." };
                    continue;
                }
                string? value = null;
                if (!NoValue.Contains(op))
                {
                    value = condition.Value?.Trim();
                    if (string.IsNullOrEmpty(value) || value.Length > ConditionValueMaxLength)
                    {
                        errors[$"{key}.value"] = new[] { $"A value is required (at most {ConditionValueMaxLength} characters)." };
                        continue;
                    }
                    if (kind == FieldKind.Number && !decimal.TryParse(value, NumberStyles.Number, CultureInfo.InvariantCulture, out _))
                    {
                        errors[$"{key}.value"] = new[] { $"{field} is compared with a number, e.g. 25000." };
                        continue;
                    }
                    if (field == "channelType" && op is "equals" or "notEquals")
                    {
                        if (!CustomFieldRules.TryParse<ChannelType>(value, out var type))
                        {
                            errors[$"{key}.value"] = new[] { $"ChannelType must be one of: {CustomFieldRules.Names<ChannelType>()}." };
                            continue;
                        }
                        value = type.ToString();
                    }
                    if (field == "sourceChannel" && op is "equals" or "notEquals")
                    {
                        if (!CRM.Shared.SourceChannels.IsValidOrEmpty(value))
                        {
                            errors[$"{key}.value"] = new[] { CRM.Shared.SourceChannels.ValidationMessage };
                            continue;
                        }
                        value = CRM.Shared.SourceChannels.NormalizeOrThrow(value);
                    }
                }
                result.Add(new WorkflowCondition(field, op, value));
            }
            return result;
        }

        /// <summary>True when every condition holds (no conditions: always). Text compares ignore case.</summary>
        public static bool Matches(IReadOnlyList<WorkflowCondition> conditions, WorkflowFacts facts) =>
            conditions.All(c => Holds(c, facts.Get(c.Field)));

        private static bool Holds(WorkflowCondition condition, object? actual)
        {
            var text = actual switch
            {
                null => null,
                decimal d => d.ToString(CultureInfo.InvariantCulture),
                bool b => b ? "true" : "false",
                _ => actual.ToString()?.Trim(),
            };
            var empty = string.IsNullOrEmpty(text);
            var value = condition.Value ?? string.Empty;
            switch (condition.Operator)
            {
                case "isEmpty": return empty;
                case "isNotEmpty": return !empty;
                case "isTrue": return actual is true;
                case "isFalse": return actual is not true;
            }
            if (actual is decimal number)
            {
                var other = decimal.Parse(value, NumberStyles.Number, CultureInfo.InvariantCulture);
                return condition.Operator switch
                {
                    "equals" => number == other,
                    "notEquals" => number != other,
                    "greaterThan" => number > other,
                    "lessThan" => number < other,
                    _ => false,
                };
            }
            if (actual is null && condition.Operator is "greaterThan" or "lessThan") return false;
            var subject = text ?? string.Empty;
            return condition.Operator switch
            {
                "equals" => string.Equals(subject, value, StringComparison.OrdinalIgnoreCase),
                "notEquals" => !string.Equals(subject, value, StringComparison.OrdinalIgnoreCase),
                "contains" => subject.Contains(value, StringComparison.OrdinalIgnoreCase),
                "startsWith" => subject.StartsWith(value, StringComparison.OrdinalIgnoreCase),
                _ => false,
            };
        }

        public static string Serialize(IReadOnlyList<WorkflowCondition> conditions) => JsonSerializer.Serialize(conditions, Json);

        public static IReadOnlyList<WorkflowCondition> ParseConditions(string json) =>
            JsonSerializer.Deserialize<List<WorkflowCondition>>(json, Json) ?? new List<WorkflowCondition>();

        // ---- action configurations ----

        /// <summary>
        /// The action's configuration, validated and normalized (as stored), or null with errors (keys
        /// <c>actionConfig.*</c>). User ids are checked against the workspace by the caller (<see cref="UserIdsOf"/>).
        /// </summary>
        public static object? CheckConfig(WorkflowAction action, JsonElement? config, Dictionary<string, string[]> errors)
        {
            var json = config is { ValueKind: JsonValueKind.Object } c ? c : (JsonElement?)null;
            if (json is null)
            {
                errors["actionConfig"] = new[] { "ActionConfig must be a JSON object." };
                return null;
            }
            var o = json.Value;
            switch (action)
            {
                case WorkflowAction.AssignOwner:
                {
                    if (!EnumOf(o, "mode", out AssignMode mode, errors)) return null;
                    var userId = Str(o, "userId");
                    var userIds = Strs(o, "userIds").Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                    var onlyIfUnassigned = !(o.TryGetProperty("onlyIfUnassigned", out var only) && only.ValueKind == JsonValueKind.False);
                    if (mode == AssignMode.Specific)
                    {
                        if (!CRM.Shared.VisibleOwners.IsRealUserId(userId) || userId!.Length > 250)
                        {
                            errors["actionConfig.userId"] = new[] { "Choose the user to assign." };
                            return null;
                        }
                        return new AssignOwnerConfig(mode, userId, Array.Empty<string>(), onlyIfUnassigned);
                    }
                    if (userIds.Count > MaxRoundRobinUsers || userIds.Any(u => !CRM.Shared.VisibleOwners.IsRealUserId(u) || u.Length > 250))
                    {
                        errors["actionConfig.userIds"] = new[] { $"At most {MaxRoundRobinUsers} user ids (none: every active staff user)." };
                        return null;
                    }
                    return new AssignOwnerConfig(mode, null, userIds, onlyIfUnassigned);
                }
                case WorkflowAction.CreateFollowUpTask:
                {
                    var subject = Str(o, "subject");
                    if (string.IsNullOrEmpty(subject) || subject.Length > TaskSubjectMaxLength)
                    {
                        errors["actionConfig.subject"] = new[] { $"The task needs a subject (at most {TaskSubjectMaxLength} characters)." };
                        return null;
                    }
                    if (!EnumOf(o, "dueUnit", out DueUnit unit, errors)) return null;
                    var max = unit == DueUnit.Hours ? MaxDueHours : MaxDueDays;
                    if (!o.TryGetProperty("dueIn", out var dueIn) || dueIn.ValueKind != JsonValueKind.Number || !dueIn.TryGetInt32(out var due)
                        || due < 0 || due > max)
                    {
                        errors["actionConfig.dueIn"] = new[] { $"DueIn is a whole number of {unit.ToString().ToLowerInvariant()} from 0 to {max}." };
                        return null;
                    }
                    TaskAssignee assignTo = TaskAssignee.RecordOwner;
                    if (o.TryGetProperty("assignTo", out _) && !EnumOf(o, "assignTo", out assignTo, errors)) return null;
                    var userId = Str(o, "userId");
                    if (assignTo == TaskAssignee.Specific && (!CRM.Shared.VisibleOwners.IsRealUserId(userId) || userId!.Length > 250))
                    {
                        errors["actionConfig.userId"] = new[] { "Choose the user the task is for." };
                        return null;
                    }
                    return new FollowUpTaskConfig(subject, due, unit, assignTo, assignTo == TaskAssignee.Specific ? userId : null);
                }
                case WorkflowAction.SendAutoReply:
                {
                    var text = Str(o, "text");
                    if (string.IsNullOrEmpty(text) || text.Length > AutoReplyMaxLength)
                    {
                        errors["actionConfig.text"] = new[] { $"The reply needs text (at most {AutoReplyMaxLength} characters)." };
                        return null;
                    }
                    var cooldown = DefaultCooldownMinutes;
                    if (o.TryGetProperty("cooldownMinutes", out var c2) && c2.ValueKind != JsonValueKind.Null
                        && (c2.ValueKind != JsonValueKind.Number || !c2.TryGetInt32(out cooldown) || cooldown < 1 || cooldown > MaxCooldownMinutes))
                    {
                        errors["actionConfig.cooldownMinutes"] = new[] { $"CooldownMinutes is 1 to {MaxCooldownMinutes} (7 days)." };
                        return null;
                    }
                    return new AutoReplyConfig(text, cooldown);
                }
                default:
                    errors["action"] = new[] { "Unknown action." };
                    return null;
            }
        }

        /// <summary>The user ids a configuration names (to check they are active staff of the workspace).</summary>
        public static IReadOnlyList<string> UserIdsOf(object config) => config switch
        {
            AssignOwnerConfig { Mode: AssignMode.Specific, UserId: { } id } => new[] { id },
            AssignOwnerConfig a => a.UserIds,
            FollowUpTaskConfig { UserId: { } id } => new[] { id },
            _ => Array.Empty<string>(),
        };

        public static string SerializeConfig(object config) => JsonSerializer.Serialize(config, config.GetType(), Json);

        public static T ParseConfig<T>(string json) => JsonSerializer.Deserialize<T>(json, Json)
                                                       ?? throw new JsonException("Empty action configuration.");

        private static string? Str(JsonElement o, string name) =>
            o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()?.Trim() : null;

        private static IEnumerable<string> Strs(JsonElement o, string name) =>
            o.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Array
                ? v.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.String).Select(e => e.GetString()!.Trim()).Where(s => s.Length > 0)
                : Enumerable.Empty<string>();

        private static bool EnumOf<T>(JsonElement o, string name, out T value, Dictionary<string, string[]> errors) where T : struct, System.Enum
        {
            if (CustomFieldRules.TryParse(Str(o, name), out value)) return true;
            errors[$"actionConfig.{name}"] = new[] { $"{char.ToUpperInvariant(name[0])}{name[1..]} must be one of: {CustomFieldRules.Names<T>()}." };
            return false;
        }
    }
}
