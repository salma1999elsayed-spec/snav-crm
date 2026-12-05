using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Data;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.CustomFields
{
    /// <summary>
    /// The workspace's custom field definitions. Listing the active fields is for every staff user (to show and fill
    /// them); everything else is for workspace admins (CRM.Admin). The tenant is the URL's, matched to the token by the
    /// tenant filter, and the context's tenant filter limits every query to it: another tenant's field is a 404.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CustomFieldDefinitions/v1")]
    [ApiController]
    public class CustomFieldDefinitionsEndpoint : ServiceControllerBase
    {
        private readonly ApplicationDbContext _db;
        private readonly IAuthorizationService _authorization;
        private readonly ICustomFieldUsage _usage;
        private readonly CustomFieldOptions _options;

        public CustomFieldDefinitionsEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db,
            IAuthorizationService authorization, ICustomFieldUsage usage, IOptions<CustomFieldOptions> options) : base(logger)
        {
            _db = db;
            _authorization = authorization;
            _usage = usage;
            _options = options.Value;
        }

        /// <summary>
        /// GET CustomFieldDefinitions/v1?entityType=Account: the active fields (staff), in display order.
        /// <c>includeInactive=true</c> adds the inactive ones, for admins only.
        /// </summary>
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, [FromQuery] string? entityType,
            [FromQuery] bool includeInactive, CancellationToken ct)
        {
            var query = _db.Set<CustomFieldDefinition>().AsNoTracking();
            if (!string.IsNullOrWhiteSpace(entityType))
            {
                if (!CustomFieldRules.TryParse<CustomFieldEntityType>(entityType, out var type))
                {
                    return Invalid("entityType", $"EntityType must be one of: {CustomFieldRules.Names<CustomFieldEntityType>()}.");
                }
                query = query.Where(d => d.EntityType == type);
            }
            if (includeInactive)
            {
                if (!(await _authorization.AuthorizeAsync(User, AuthPolicies.Admin)).Succeeded)
                {
                    return Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Forbidden",
                        detail: "Only workspace administrators can list inactive fields.");
                }
            }
            else
            {
                query = query.Where(d => d.IsActive);
            }

            var fields = await query.OrderBy(d => d.EntityType).ThenBy(d => d.SortOrder).ThenBy(d => d.Label).ToListAsync(ct);
            return Results.Json(fields.Select(CustomFieldDefinitionView.From).ToList());
        }

        [HttpGet("{id:guid}")]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, Guid id, CancellationToken ct) =>
            await _db.Set<CustomFieldDefinition>().AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct) is { } field
                ? Results.Json(CustomFieldDefinitionView.From(field))
                : NotFound(id);

        [HttpPost]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CreateCustomFieldDefinition body, CancellationToken ct)
        {
            var validation = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateCustomFieldDefinition>>().ValidateAsync(body, ct);
            if (!validation.IsValid)
            {
                validation.AddToModelState(ModelState);
                return Results.BadRequest(new ValidationProblemDetails(ModelState));
            }
            CustomFieldRules.TryParse<CustomFieldEntityType>(body.EntityType, out var entityType);
            CustomFieldRules.TryParse<CustomFieldType>(body.Type, out var type);
            var key = body.Key!;
            var fields = _db.Set<CustomFieldDefinition>();

            if (await fields.AnyAsync(d => d.EntityType == entityType && d.Key == key, ct))
            {
                return KeyTaken(entityType, key);
            }
            var active = body.IsActive ?? true;
            if (active && await LimitReachedAsync(entityType, null, ct) is { } limit)
            {
                return limit;
            }

            var field = new CustomFieldDefinition
            {
                Id = Guid.NewGuid(),
                EntityType = entityType,
                Key = key,
                Label = body.Label!.Trim(),
                Type = type,
                Options = CustomFieldDefinition.OptionsJson(CustomFieldRules.CleanOptions(body.Options)),
                IsRequired = body.IsRequired ?? false,
                SortOrder = body.SortOrder ?? await NextSortOrderAsync(entityType, ct),
                IsActive = active,
                HelpText = string.IsNullOrWhiteSpace(body.HelpText) ? null : body.HelpText.Trim(),
            };
            fields.Add(field);
            try
            {
                await _db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
            {
                return KeyTaken(entityType, key); // created by someone else in the meantime
            }
            _logger.LogInformation("Custom field {EntityType}.{Key} created", entityType, key);
            return Results.Json(CustomFieldDefinitionView.From(field), statusCode: StatusCodes.Status201Created);
        }

        [HttpPut("{id:guid}")]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, Guid id, [FromBody] UpdateCustomFieldDefinition body, CancellationToken ct)
        {
            var validation = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateCustomFieldDefinition>>().ValidateAsync(body, ct);
            if (!validation.IsValid)
            {
                validation.AddToModelState(ModelState);
                return Results.BadRequest(new ValidationProblemDetails(ModelState));
            }
            if (await _db.Set<CustomFieldDefinition>().FirstOrDefaultAsync(d => d.Id == id, ct) is not { } field)
            {
                return NotFound(id);
            }

            // What a field is never changes: its values depend on it.
            var errors = new Dictionary<string, string[]>();
            if (body.Key is not null && body.Key != field.Key)
                errors["key"] = new[] { "Key cannot be changed." };
            if (body.Type is not null && (!CustomFieldRules.TryParse<CustomFieldType>(body.Type, out var type) || type != field.Type))
                errors["type"] = new[] { "Type cannot be changed." };
            if (body.EntityType is not null && (!CustomFieldRules.TryParse<CustomFieldEntityType>(body.EntityType, out var entityType) || entityType != field.EntityType))
                errors["entityType"] = new[] { "EntityType cannot be changed." };
            if (body.Options is not null && CustomFieldRules.OptionErrors(field.Type, body.Options).ToArray() is { Length: > 0 } optionErrors)
                errors["options"] = optionErrors;
            if (errors.Count > 0)
            {
                return Results.BadRequest(new ValidationProblemDetails(errors));
            }

            if (body.IsActive == true && !field.IsActive && await LimitReachedAsync(field.EntityType, field.Id, ct) is { } limit)
            {
                return limit;
            }

            if (body.Label is not null) field.Label = body.Label.Trim();
            if (body.Options is not null) field.Options = CustomFieldDefinition.OptionsJson(CustomFieldRules.CleanOptions(body.Options));
            if (body.IsRequired is { } required) field.IsRequired = required;
            if (body.SortOrder is { } sortOrder) field.SortOrder = sortOrder;
            if (body.IsActive is { } isActive) field.IsActive = isActive;
            if (body.HelpText is not null) field.HelpText = string.IsNullOrWhiteSpace(body.HelpText) ? null : body.HelpText.Trim();
            await _db.SaveChangesAsync(ct);
            return Results.Json(CustomFieldDefinitionView.From(field));
        }

        /// <summary>Deletes a field nobody has filled in; a field with values is deactivated instead (its values stay).</summary>
        [HttpDelete("{id:guid}")]
        [Authorize(Policy = AuthPolicies.Admin)]
        public async System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await _db.Set<CustomFieldDefinition>().FirstOrDefaultAsync(d => d.Id == id, ct) is not { } field)
            {
                return NotFound(id);
            }
            string outcome;
            if (await _usage.HasValuesAsync(field.Id, ct))
            {
                field.IsActive = false;
                outcome = CustomFieldDeleteResult.Deactivated;
            }
            else
            {
                _db.Remove(field);
                outcome = CustomFieldDeleteResult.Deleted;
            }
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Custom field {EntityType}.{Key}: {Outcome}", field.EntityType, field.Key, outcome);
            return Results.Json(new CustomFieldDeleteResult(field.Id, outcome));
        }

        private async System.Threading.Tasks.Task<IResult?> LimitReachedAsync(CustomFieldEntityType entityType, Guid? except, CancellationToken ct)
        {
            var active = await _db.Set<CustomFieldDefinition>()
                .CountAsync(d => d.EntityType == entityType && d.IsActive && d.Id != except, ct);
            return active < _options.MaxActivePerEntity
                ? null
                : Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "LimitReached",
                    detail: $"{entityType} already has {active} active custom fields; the most is {_options.MaxActivePerEntity}. Deactivate one first.");
        }

        private async System.Threading.Tasks.Task<int> NextSortOrderAsync(CustomFieldEntityType entityType, CancellationToken ct) =>
            (await _db.Set<CustomFieldDefinition>().Where(d => d.EntityType == entityType)
                .MaxAsync(d => (int?)d.SortOrder, ct) ?? -1) + 1;

        private static IResult KeyTaken(CustomFieldEntityType entityType, string key) =>
            Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "KeyTaken",
                detail: $"{entityType} already has a custom field with key '{key}' (inactive ones included).");

        private static IResult NotFound(Guid id) =>
            Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound", detail: $"No custom field {id}.");

        private static IResult Invalid(string field, string message) =>
            Results.BadRequest(new ValidationProblemDetails(new Dictionary<string, string[]> { [field] = new[] { message } }));
    }
}
