using FluentValidation;

namespace CRM.CustomFields
{
    /// <summary>POST CustomFieldDefinitions/v1.</summary>
    public sealed record CreateCustomFieldDefinition(string? EntityType, string? Key, string? Label, string? Type,
        List<string>? Options, bool? IsRequired, int? SortOrder, bool? IsActive, string? HelpText);

    /// <summary>
    /// PUT CustomFieldDefinitions/v1/{id}: what is sent changes, what is left out (null) stays; an empty help text clears
    /// it. EntityType, Key and Type may be sent only with their current values: they cannot change.
    /// </summary>
    public sealed record UpdateCustomFieldDefinition(string? Label, List<string>? Options, bool? IsRequired, int? SortOrder,
        bool? IsActive, string? HelpText, string? EntityType, string? Key, string? Type);

    public sealed record CustomFieldDefinitionView(Guid Id, string EntityType, string Key, string Label, string Type,
        IReadOnlyList<string> Options, bool IsRequired, int SortOrder, bool IsActive, string? HelpText, DateTime CreatedAt,
        DateTime? LastModified)
    {
        public static CustomFieldDefinitionView From(CustomFieldDefinition d) => new(d.Id, d.EntityType.ToString(), d.Key,
            d.Label, d.Type.ToString(), d.OptionList(), d.IsRequired, d.SortOrder, d.IsActive, d.HelpText,
            DateTime.SpecifyKind(d.CreatedAt, DateTimeKind.Utc),
            d.LastModified is { } modified ? DateTime.SpecifyKind(modified, DateTimeKind.Utc) : null);
    }

    public sealed record CustomFieldDeleteResult(Guid Id, string Outcome)
    {
        public const string Deleted = "Deleted";
        public const string Deactivated = "Deactivated";
    }

    /// <summary>The rules every definition follows.</summary>
    public static class CustomFieldRules
    {
        public const string KeyPattern = "^[a-z][a-z0-9_]{1,49}$";
        public const int LabelMaxLength = 100;
        public const int HelpTextMaxLength = 250;
        public const int MaxOptions = 100;
        public const int OptionMaxLength = 100;
        public const int MaxSortOrder = 100_000;

        /// <summary>An enum value by its exact name, any case (numbers are not names).</summary>
        public static bool TryParse<T>(string? value, out T result) where T : struct, Enum
        {
            result = default;
            var name = Enum.GetNames<T>().FirstOrDefault(n => string.Equals(n, value?.Trim(), StringComparison.OrdinalIgnoreCase));
            return name is not null && Enum.TryParse(name, out result);
        }

        public static string Names<T>() where T : struct, Enum => string.Join(", ", Enum.GetNames<T>());

        /// <summary>Picklist choices: trimmed, then checked; the reasons they are not valid, or none.</summary>
        public static IEnumerable<string> OptionErrors(CustomFieldType type, IReadOnlyCollection<string>? options)
        {
            if (type != CustomFieldType.Picklist)
            {
                if (options is { Count: > 0 }) yield return "Only a Picklist field has options.";
                yield break;
            }
            if (options is not { Count: > 0 })
            {
                yield return "A Picklist field needs at least one option.";
                yield break;
            }
            if (options.Count > MaxOptions) yield return $"At most {MaxOptions} options.";
            if (options.Any(string.IsNullOrWhiteSpace)) yield return "Options cannot be blank.";
            if (options.Any(o => o?.Trim().Length > OptionMaxLength)) yield return $"An option has at most {OptionMaxLength} characters.";
            if (options.Where(o => !string.IsNullOrWhiteSpace(o)).Select(o => o.Trim())
                    .GroupBy(o => o, StringComparer.OrdinalIgnoreCase).Any(g => g.Count() > 1))
            {
                yield return "Options must be different from each other.";
            }
        }

        public static List<string>? CleanOptions(IReadOnlyCollection<string>? options) =>
            options?.Select(o => o.Trim()).ToList();
    }

    public sealed class CreateCustomFieldDefinitionValidator : AbstractValidator<CreateCustomFieldDefinition>
    {
        public CreateCustomFieldDefinitionValidator()
        {
            RuleFor(x => x.EntityType).Must(v => CustomFieldRules.TryParse<CustomFieldEntityType>(v, out _))
                .WithMessage($"EntityType must be one of: {CustomFieldRules.Names<CustomFieldEntityType>()}.");
            RuleFor(x => x.Type).Must(v => CustomFieldRules.TryParse<CustomFieldType>(v, out _))
                .WithMessage($"Type must be one of: {CustomFieldRules.Names<CustomFieldType>()}.");
            RuleFor(x => x.Key).NotEmpty().Matches(CustomFieldRules.KeyPattern)
                .WithMessage("Key must be 2-50 characters: lowercase letters, digits and _, starting with a letter.");
            RuleFor(x => x.Label).Must(l => !string.IsNullOrWhiteSpace(l)).WithMessage("Label is required.")
                .Must(l => l == null || l.Trim().Length <= CustomFieldRules.LabelMaxLength)
                .WithMessage($"Label has at most {CustomFieldRules.LabelMaxLength} characters.");
            RuleFor(x => x.HelpText).MaximumLength(CustomFieldRules.HelpTextMaxLength);
            RuleFor(x => x.SortOrder).InclusiveBetween(0, CustomFieldRules.MaxSortOrder).When(x => x.SortOrder is not null);
            RuleFor(x => x.Options).Custom((options, context) =>
            {
                if (!CustomFieldRules.TryParse<CustomFieldType>(context.InstanceToValidate.Type, out var type)) return;
                foreach (var error in CustomFieldRules.OptionErrors(type, options)) context.AddFailure(nameof(CreateCustomFieldDefinition.Options), error);
            });
        }
    }

    /// <summary>What can be checked without the stored field; the options against its type are checked by the endpoint.</summary>
    public sealed class UpdateCustomFieldDefinitionValidator : AbstractValidator<UpdateCustomFieldDefinition>
    {
        public UpdateCustomFieldDefinitionValidator()
        {
            RuleFor(x => x.Label).Must(l => !string.IsNullOrWhiteSpace(l)).WithMessage("Label cannot be empty.")
                .Must(l => l!.Trim().Length <= CustomFieldRules.LabelMaxLength)
                .WithMessage($"Label has at most {CustomFieldRules.LabelMaxLength} characters.")
                .When(x => x.Label is not null);
            RuleFor(x => x.HelpText).MaximumLength(CustomFieldRules.HelpTextMaxLength);
            RuleFor(x => x.SortOrder).InclusiveBetween(0, CustomFieldRules.MaxSortOrder).When(x => x.SortOrder is not null);
        }
    }
}
