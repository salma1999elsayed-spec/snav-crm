using System.Globalization;
using System.Linq.Expressions;
using System.Text.Json;
using BuildingBlocks.Core.Model;
using BuildingBlocks.Web;
using CRM.Data;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace CRM.CustomFields
{
    /// <summary>PUT …/custom-fields: <c>{ "values": { "key": value } }</c>. Only the keys sent change; null clears.</summary>
    public sealed record CustomFieldValuesBody(Dictionary<string, JsonElement>? Values);

    /// <summary>One active field of a record and its value (string, number, "yyyy-MM-dd", true/false, or null).</summary>
    public sealed record CustomFieldValueView(string Key, string Label, string Type, IReadOnlyList<string> Options,
        bool IsRequired, string? HelpText, int SortOrder, object? Value);

    /// <summary>
    /// The custom field values of one Lead, Contact, Account or Opportunity, for staff who can see the record (the team
    /// visibility rule of the lists and of owner reassignment: own, reports', managed department's; all for CRM.Admin;
    /// ERP accounts and contacts for everyone). A record that does not exist, is another tenant's or cannot be seen
    /// is a 404. Only active fields are shown and set; an inactive field's values stay stored.
    /// </summary>
    [ApiController]
    public class CustomFieldValuesEndpoint : ServiceControllerBase
    {
        private const string Route =
            $"~/api/{{__tenant__}}/{Constants.ModuleName}/{{entity:regex(^(Accounts|Contacts|Leads|Opportunitys)$)}}/v1/{{id:guid}}/custom-fields";

        private readonly ApplicationDbContext _db;
        private readonly IRecordVisibility _visibility;

        public CustomFieldValuesEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, IRecordVisibility visibility) : base(logger)
        {
            _db = db;
            _visibility = visibility;
        }

        [HttpGet(Route)]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, string entity, Guid id, CancellationToken ct)
        {
            var type = EntityTypeOf(entity);
            if (!await CanSeeAsync(type, id, ct))
            {
                return NotFound(entity, id);
            }
            return Results.Json(await ViewAsync(type, id, ct));
        }

        [HttpPut(Route)]
        public async System.Threading.Tasks.Task<IResult> Put(string __tenant__, string entity, Guid id,
            [FromBody] CustomFieldValuesBody? body, CancellationToken ct)
        {
            var type = EntityTypeOf(entity);
            if (!await CanSeeAsync(type, id, ct))
            {
                return NotFound(entity, id);
            }
            if (body?.Values is null)
            {
                return Invalid(new() { ["values"] = new[] { "Send { \"values\": { \"key\": value } }." } });
            }

            var fields = await _db.Set<CustomFieldDefinition>().Where(d => d.EntityType == type).ToListAsync(ct);
            var stored = await _db.Set<CustomFieldValue>().Where(v => v.EntityType == type && v.RecordId == id).ToListAsync(ct);

            // Check every value first: one bad value changes nothing.
            var errors = new Dictionary<string, string[]>();
            var parsed = new List<(CustomFieldDefinition Field, CustomFieldValue? Value)>();
            foreach (var (key, json) in body.Values)
            {
                var field = fields.FirstOrDefault(f => f.Key == key);
                if (field is null || !field.IsActive)
                {
                    errors[$"values.{key}"] = new[] { field is null ? $"{type} has no custom field '{key}'." : $"The field '{key}' is inactive." };
                    continue;
                }
                var current = stored.FirstOrDefault(v => v.DefinitionId == field.Id);
                var (value, error) = Parse(field, json, current);
                if (error is not null)
                {
                    errors[$"values.{key}"] = new[] { error };
                    continue;
                }
                parsed.Add((field, value));
            }
            if (errors.Count > 0)
            {
                return Invalid(errors);
            }

            foreach (var (field, value) in parsed)
            {
                var current = stored.FirstOrDefault(v => v.DefinitionId == field.Id);
                if (value is null)
                {
                    if (current is not null) _db.Remove(current); // cleared: no row
                }
                else if (current is null)
                {
                    _db.Add(value with { Id = Guid.NewGuid(), DefinitionId = field.Id, EntityType = type, RecordId = id, Key = field.Key });
                }
                else
                {
                    current.TextValue = value.TextValue;
                    current.NumberValue = value.NumberValue;
                    current.DateValue = value.DateValue;
                    current.BoolValue = value.BoolValue;
                }
            }
            try
            {
                await _db.SaveChangesAsync(ct); // the values and their audit row together
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
            {
                return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Conflict",
                    detail: "These custom fields were changed at the same time by someone else. Reload and try again.");
            }
            return Results.Json(await ViewAsync(type, id, ct));
        }

        /// <summary>
        /// The value to store (null: clear), or why it is not valid. A value equal to the stored one is taken as it is,
        /// so a picklist value whose option was removed later can be sent back unchanged.
        /// </summary>
        public static (CustomFieldValue? Value, string? Error) Parse(CustomFieldDefinition field, JsonElement json, CustomFieldValue? current)
        {
            var isEmpty = json.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined
                          || (json.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(json.GetString()));
            if (isEmpty)
            {
                return field.IsRequired ? (null, $"'{field.Label}' is required and cannot be cleared.") : (null, null);
            }

            switch (field.Type)
            {
                case CustomFieldType.Text:
                case CustomFieldType.LongText:
                {
                    if (json.ValueKind != JsonValueKind.String) return (null, "Expected text.");
                    var text = json.GetString()!.Trim();
                    var max = field.Type == CustomFieldType.Text ? CustomFieldValue.TextMaxLength : CustomFieldValue.LongTextMaxLength;
                    return text.Length > max ? (null, $"At most {max} characters.") : (new CustomFieldValue { TextValue = text }, null);
                }
                case CustomFieldType.Number:
                {
                    if (json.ValueKind != JsonValueKind.Number || !json.TryGetDecimal(out var number)) return (null, "Expected a number.");
                    if (Math.Abs(number) >= 100_000_000_000_000m) return (null, "The number is too large (at most 14 digits before the point).");
                    if (decimal.Round(number, 4) != number) return (null, "At most 4 decimal places.");
                    return (new CustomFieldValue { NumberValue = number }, null);
                }
                case CustomFieldType.Date:
                {
                    if (json.ValueKind != JsonValueKind.String
                        || !DateOnly.TryParseExact(json.GetString(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
                    {
                        return (null, "Expected a date as yyyy-MM-dd.");
                    }
                    return (new CustomFieldValue { DateValue = date }, null);
                }
                case CustomFieldType.Checkbox:
                    return json.ValueKind is JsonValueKind.True or JsonValueKind.False
                        ? (new CustomFieldValue { BoolValue = json.GetBoolean() }, null)
                        : (null, "Expected true or false.");
                case CustomFieldType.Picklist:
                {
                    if (json.ValueKind != JsonValueKind.String) return (null, "Expected one of the options.");
                    var choice = json.GetString()!.Trim();
                    if (current?.TextValue is { } kept && string.Equals(kept, choice, StringComparison.Ordinal))
                    {
                        return (new CustomFieldValue { TextValue = kept }, null); // unchanged, even if no longer an option
                    }
                    var option = field.OptionList().FirstOrDefault(o => string.Equals(o, choice, StringComparison.OrdinalIgnoreCase));
                    return option is null
                        ? (null, $"Not one of the options: {string.Join(", ", field.OptionList())}.")
                        : (new CustomFieldValue { TextValue = option }, null);
                }
                default:
                    return (null, "Unknown field type.");
            }
        }

        private async System.Threading.Tasks.Task<List<CustomFieldValueView>> ViewAsync(CustomFieldEntityType type, Guid id, CancellationToken ct)
        {
            var fields = await _db.Set<CustomFieldDefinition>().AsNoTracking()
                .Where(d => d.EntityType == type && d.IsActive).OrderBy(d => d.SortOrder).ThenBy(d => d.Label).ToListAsync(ct);
            var values = await _db.Set<CustomFieldValue>().AsNoTracking()
                .Where(v => v.EntityType == type && v.RecordId == id).ToDictionaryAsync(v => v.DefinitionId, ct);
            return fields.Select(f => new CustomFieldValueView(f.Key, f.Label, f.Type.ToString(), f.OptionList(), f.IsRequired,
                f.HelpText, f.SortOrder, values.TryGetValue(f.Id, out var v) ? ValueOf(v) : null)).ToList();
        }

        private static object? ValueOf(CustomFieldValue v) =>
            v.TextValue as object
            ?? (v.NumberValue is { } n ? CustomFieldValue.Normalize(n)
                : v.DateValue is { } d ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                : v.BoolValue);

        /// <summary>The record exists in this tenant and the caller may see it (the lists' rule).</summary>
        private async System.Threading.Tasks.Task<bool> CanSeeAsync(CustomFieldEntityType type, Guid id, CancellationToken ct)
        {
            var visible = await _visibility.GetAsync(ct);
            return type switch
            {
                CustomFieldEntityType.Account => await VisibleAsync<CRM.Models.Account>(id, visible, a => a.ErpId != null, ct),
                CustomFieldEntityType.Contact => await VisibleAsync<CRM.Models.Contact>(id, visible, c => c.ErpId != null, ct),
                CustomFieldEntityType.Lead => await VisibleAsync<CRM.Models.Lead>(id, visible, null, ct),
                _ => await VisibleAsync<CRM.Models.Opportunity>(id, visible, null, ct),
            };
        }

        private System.Threading.Tasks.Task<bool> VisibleAsync<T>(Guid id, VisibleOwners visible,
            Expression<Func<T, bool>>? alsoVisible, CancellationToken ct) where T : Aggregate<Guid>, IHasOwner =>
            _db.Set<T>().VisibleTo(visible, x => x.OwnerId, alsoVisible).AnyAsync(x => x.Id == id, ct);

        private static CustomFieldEntityType EntityTypeOf(string entity) => entity switch
        {
            "Accounts" => CustomFieldEntityType.Account,
            "Contacts" => CustomFieldEntityType.Contact,
            "Leads" => CustomFieldEntityType.Lead,
            _ => CustomFieldEntityType.Opportunity,
        };

        private static IResult NotFound(string entity, Guid id) =>
            Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: $"No {entity} record {id}.");

        private static IResult Invalid(Dictionary<string, string[]> errors) => Results.BadRequest(new ValidationProblemDetails(errors));
    }
}
