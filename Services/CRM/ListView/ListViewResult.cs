namespace CRM.ListView
{
    /// <summary>
    /// A saved list view as the API answers it. <see cref="Columns"/> is the visible column keys in order (empty: the
    /// page's defaults); <see cref="SortField"/>/<see cref="SortDirection"/> the order it opens in (null: the page's).
    /// </summary>
    public record ListViewResult(Guid Id, string Name, string EntityType, string Visibility, string? OwnerId, string? FiltersJson)
    {
        public IReadOnlyList<string> Columns { get; init; } = Array.Empty<string>();
        public string? SortField { get; init; }
        public string? SortDirection { get; init; }

        public static ListViewResult From(CRM.Models.ListView v) =>
            new(v.Id, v.Name, v.EntityType, v.Visibility, v.OwnerId, v.FiltersJson)
            {
                Columns = ListViewLayout.ReadColumns(v.ColumnsJson),
                SortField = string.IsNullOrWhiteSpace(v.SortField) ? null : v.SortField,
                SortDirection = string.IsNullOrWhiteSpace(v.SortField) ? null : v.SortDirection,
            };
    }

    /// <summary>The per-user default view of a record type: a saved view's id or "builtin:&lt;name&gt;"; null when none.</summary>
    public record ListViewDefaultResult(string EntityType, string? ViewKey);
}
