using System.Text.Json;
using BuildingBlocks.Core.Model;

namespace CRM.CustomFields
{
    /// <summary>The records a custom field can be added to.</summary>
    public enum CustomFieldEntityType
    {
        Lead,
        Contact,
        Account,
        Opportunity,
    }

    /// <summary>What a custom field holds (fixed once the field exists).</summary>
    public enum CustomFieldType
    {
        Text,
        LongText,
        Number,
        Date,
        Checkbox,
        Picklist,
    }

    /// <summary>
    /// A field a workspace admin adds to one record type (CRM.CustomFieldDefinition). <see cref="Key"/>, <see cref="Type"/>
    /// and <see cref="EntityType"/> never change; the rest can. A field with values is deactivated rather than deleted.
    /// The tenant filter, tenant stamping and the audit log apply as for every aggregate.
    /// </summary>
    public record CustomFieldDefinition : Aggregate<Guid>
    {
        public CustomFieldEntityType EntityType { get; set; }

        /// <summary>The technical name (<c>^[a-z][a-z0-9_]{1,49}$</c>), unique per tenant and entity type, inactive fields included.</summary>
        public string Key { get; set; } = string.Empty;

        public string Label { get; set; } = string.Empty;

        public CustomFieldType Type { get; set; }

        /// <summary>A picklist's choices as a JSON array of strings; null for other types.</summary>
        public string? Options { get; set; }

        public bool IsRequired { get; set; }

        public int SortOrder { get; set; }

        public bool IsActive { get; set; } = true;

        public string? HelpText { get; set; }

        public IReadOnlyList<string> OptionList() =>
            string.IsNullOrEmpty(Options) ? Array.Empty<string>() : JsonSerializer.Deserialize<List<string>>(Options)!;

        public static string? OptionsJson(IReadOnlyCollection<string>? options) =>
            options is { Count: > 0 } ? JsonSerializer.Serialize(options) : null;
    }

    /// <summary>The "CustomFields" settings section.</summary>
    public sealed class CustomFieldOptions
    {
        public const string SectionName = "CustomFields";

        /// <summary>The most active fields one record type may have per tenant.</summary>
        public int MaxActivePerEntity { get; set; } = 50;
    }

    /// <summary>Whether a field has values on any record (then it is deactivated instead of deleted).</summary>
    public interface ICustomFieldUsage
    {
        System.Threading.Tasks.Task<bool> HasValuesAsync(Guid definitionId, CancellationToken cancellationToken);
    }

    public static class CustomFieldServiceCollectionExtensions
    {
        public static IServiceCollection AddCrmCustomFields(this IServiceCollection services)
        {
            services.AddOptions<CustomFieldOptions>()
                .BindConfiguration(CustomFieldOptions.SectionName)
                .Validate(o => o.MaxActivePerEntity > 0, $"{CustomFieldOptions.SectionName}:MaxActivePerEntity must be positive.")
                .ValidateOnStart();
            services.AddScoped<ICustomFieldUsage, CustomFieldUsage>();
            return services;
        }
    }
}
