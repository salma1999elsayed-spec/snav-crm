using System.Text.Json;
using System.Text.RegularExpressions;
using FluentValidation;

namespace CRM.ListView
{
    /// <summary>
    /// The columns and sort a list view keeps, checked the same way on create and update. Column and sort keys are the
    /// list page's own column keys (e.g. "billingCity"), so the server keeps them as given but refuses anything that
    /// is not a plain key. A missing or unreadable ColumnsJson reads as no columns: the page shows its defaults.
    /// </summary>
    public static partial class ListViewLayout
    {
        public const int MaxColumns = 60;
        public const int MaxKeyLength = 64;
        public const int MaxViewKeyLength = 120;
        public const string BuiltInPrefix = "builtin:";

        [GeneratedRegex("^[A-Za-z][A-Za-z0-9_.]*$")]
        private static partial Regex KeyPattern();

        public static bool IsKey(string? key) =>
            !string.IsNullOrWhiteSpace(key) && key.Length <= MaxKeyLength && KeyPattern().IsMatch(key);

        public static bool IsDirection(string? direction) => direction is "asc" or "desc";

        public static IReadOnlyList<string> ReadColumns(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return Array.Empty<string>();
            try { return JsonSerializer.Deserialize<List<string>>(json)?.Where(IsKey).ToList() ?? (IReadOnlyList<string>)Array.Empty<string>(); }
            catch (JsonException) { return Array.Empty<string>(); }
        }

        /// <summary>null for no columns, so an empty choice stores nothing.</summary>
        public static string? WriteColumns(IReadOnlyList<string>? columns) =>
            columns is null || columns.Count == 0 ? null : JsonSerializer.Serialize(columns);

        /// <summary>The rules shared by CreateListView and UpdateListView.</summary>
        public static void AddRules<T>(AbstractValidator<T> v, Func<T, IReadOnlyList<string>?> columns,
            Func<T, string?> sortField, Func<T, string?> sortDirection)
        {
            v.RuleFor(x => columns(x)).Must(c => c is null || c.Count <= MaxColumns)
                .OverridePropertyName("Columns").WithMessage($"A list view shows at most {MaxColumns} columns.");
            v.RuleFor(x => columns(x)).Must(c => c is null || c.All(IsKey))
                .OverridePropertyName("Columns").WithMessage("Each column is a column key (letters, digits, '_' or '.', at most 64 characters).");
            v.RuleFor(x => columns(x)).Must(c => c is null || c.Distinct(StringComparer.OrdinalIgnoreCase).Count() == c.Count)
                .OverridePropertyName("Columns").WithMessage("A column is listed twice.");
            v.RuleFor(x => sortField(x)).Must(f => string.IsNullOrEmpty(f) || IsKey(f))
                .OverridePropertyName("SortField").WithMessage("The sort field is a column key (letters, digits, '_' or '.', at most 64 characters).");
            v.RuleFor(x => sortDirection(x)).Must((x, d) => string.IsNullOrEmpty(sortField(x)) ? string.IsNullOrEmpty(d) : IsDirection(d))
                .OverridePropertyName("SortDirection").WithMessage("The sort direction is 'asc' or 'desc', and is only given with a sort field.");
        }
    }
}
