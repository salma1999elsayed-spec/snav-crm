// CRM/AssignmentRule/AssignmentRuleFields.cs
namespace CRM.AssignmentRule;

/// <summary>
/// What an assignment rule can match on. CreateLead routes a new lead to the first active rule
/// (by priority) whose field equals its value, ignoring case — so a rule on any other record
/// type, field or operator would be saved but never match, and is refused instead.
/// </summary>
public static class AssignmentRuleFields
{
    public const string EntityType = "Lead";
    public const string EqualsOperator = "Equals";
    public static readonly string[] LeadFields = { "Industry", "Country", "City" };

    public static bool IsSupportedField(string? fieldName) => fieldName is not null && LeadFields.Contains(fieldName);

    /// <summary>Blank means Equals, the only comparison rules make.</summary>
    public static bool IsSupportedOperator(string? op) => string.IsNullOrWhiteSpace(op) || op == EqualsOperator;

    public static string FieldMessage => $"A rule can match on {string.Join(", ", LeadFields)}.";
}
