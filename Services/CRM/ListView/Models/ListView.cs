using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record ListView : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string EntityType { get; set; }
        public string Visibility { get; set; } = "OnlyMe";
        public string? OwnerId { get; set; }
        public string? FiltersJson { get; set; }

        /// <summary>The visible columns in their order, as a JSON array of column keys; null shows the page's defaults.</summary>
        public string? ColumnsJson { get; set; }

        /// <summary>The column the view sorts by (the page's column key); null keeps the page's default order.</summary>
        public string? SortField { get; set; }

        /// <summary>"asc" or "desc" when <see cref="SortField"/> is set.</summary>
        public string? SortDirection { get; set; }

        public ListView(string name, string entityType, string visibility, string? ownerId, string? filtersJson)
        {
            Name = name;
            EntityType = entityType;
            Visibility = visibility;
            OwnerId = ownerId;
            FiltersJson = filtersJson;
        }
    }

    /// <summary>
    /// The list view a user opens a record type's list with: a saved view's id, or "builtin:&lt;name&gt;" for one of the
    /// page's built-in views. One per user and record type; it never changes the view itself, so shared views stay as
    /// their owner made them.
    /// </summary>
    public record ListViewDefault : Aggregate<Guid>
    {
        public string UserId { get; set; }
        public string EntityType { get; set; }
        public string ViewKey { get; set; }

        public ListViewDefault(string userId, string entityType, string viewKey)
        {
            UserId = userId;
            EntityType = entityType;
            ViewKey = viewKey;
        }
    }
}
