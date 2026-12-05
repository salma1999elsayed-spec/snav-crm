using System.Linq.Expressions;
using FluentValidation;

namespace CRM.Leads;

/// <summary>
/// A lead's address as a compound field: Street, City, State/Province, Zip/Postal Code
/// and Country, each with the standard length.
/// </summary>
public static class LeadAddressRules
{
    public const int StreetMax = 255, CityMax = 40, StateMax = 80, ZipMax = 20, CountryMax = 80;

    public static void Apply<T>(AbstractValidator<T> validator,
        Expression<Func<T, string?>> street, Expression<Func<T, string?>> city, Expression<Func<T, string?>> state,
        Expression<Func<T, string?>> zip, Expression<Func<T, string?>> country)
    {
        validator.RuleFor(street).MaximumLength(StreetMax).WithMessage($"Street can be up to {StreetMax} characters.");
        validator.RuleFor(city).MaximumLength(CityMax).WithMessage($"City can be up to {CityMax} characters.");
        validator.RuleFor(state).MaximumLength(StateMax).WithMessage($"State/Province can be up to {StateMax} characters.");
        validator.RuleFor(zip).MaximumLength(ZipMax).WithMessage($"Zip/Postal Code can be up to {ZipMax} characters.");
        validator.RuleFor(country).MaximumLength(CountryMax).WithMessage($"Country can be up to {CountryMax} characters.");
    }
}

/// <summary>The lead's optional text fields an update can empty (UpdateLead.ClearedFields).</summary>
public static class LeadClearableFields
{
    public static readonly IReadOnlySet<string> Names = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "Street", "City", "StateProvince", "Country", "ZipPostalCode",
        "Salutation", "Title", "Website", "Phone", "Email", "Industry",
    };
}
