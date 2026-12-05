using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Shared
{
    /// <summary>
    /// Base for the standard REST routes ({Entities}/v1, /all, /page, /{id}) that serve the screens from the same
    /// handlers as the gRPC services. A command's validator (when it has one) runs first: its failures answer 400 with
    /// the field errors, as the other endpoints do.
    /// </summary>
    public abstract class RestControllerBase : ServiceControllerBase
    {
        protected RestControllerBase(ILogger logger) : base(logger) { }

        /// <summary>Validates, then sends: 400 with the field errors, else the handler's answer as JSON.</summary>
        protected async System.Threading.Tasks.Task<IResult> Send<TResult>(MediatR.IRequest<TResult> request, CancellationToken ct,
            Func<TResult, System.Threading.Tasks.Task<object?>>? shape = null)
        {
            var invalid = await Validate(request, ct);
            if (invalid is not null) return invalid;
            var result = await Mediator.Send(request, ct);
            return Results.Json(shape is null ? result : await shape(result));
        }

        /// <summary>400 with the field errors of the request's validator, or null when it is valid (or has none).</summary>
        protected async System.Threading.Tasks.Task<IResult?> Validate(object request, CancellationToken ct)
        {
            var validatorType = typeof(IValidator<>).MakeGenericType(request.GetType());
            if (HttpContext.RequestServices.GetService(validatorType) is not IValidator validator) return null;
            var result = await validator.ValidateAsync(new ValidationContext<object>(request), ct);
            if (result.IsValid) return null;
            _logger.LogWarning("Validation failed {Endpoint}, {ValidResult}", HttpContext.Request.Path, result);
            result.AddToModelState(ModelState);
            return Results.BadRequest(new ValidationProblemDetails(ModelState));
        }

        /// <summary>400 with one field's message (a body the handler's command cannot be made from).</summary>
        protected IResult Invalid(string field, string message)
        {
            ModelState.AddModelError(field, message);
            return Results.BadRequest(new ValidationProblemDetails(ModelState));
        }

        /// <summary>A Guid from a body field that may be "", absent or the empty Guid (all: none).</summary>
        protected static Guid? IdOrNull(string? value) =>
            Guid.TryParse(value, out var id) && id != Guid.Empty ? id : null;

        /// <summary>Text trimmed, or null when it is absent or blank (codes, SKUs: a blank one is none).</summary>
        protected static string? TrimOrNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        /// <summary>The id of a body that must name its record, or null (the empty Guid included).</summary>
        protected static Guid? RealId(Guid? id) => id is { } g && g != Guid.Empty ? g : null;
    }

    /// <summary>
    /// An /all body that filters by fields: { filters: { ProductId: { value: "…" } } } (or a bare value per key).
    /// Keys are matched without regard to case.
    /// </summary>
    public sealed class RestFilterBody
    {
        public Dictionary<string, System.Text.Json.JsonElement>? Filters { get; set; }

        public string? Value(string key)
        {
            if (Filters is null) return null;
            foreach (var (name, element) in Filters)
            {
                if (!string.Equals(name, key, StringComparison.OrdinalIgnoreCase)) continue;
                var e = element.ValueKind == System.Text.Json.JsonValueKind.Object && element.TryGetProperty("value", out var v) ? v : element;
                return e.ValueKind switch
                {
                    System.Text.Json.JsonValueKind.String => e.GetString(),
                    System.Text.Json.JsonValueKind.True => "true",
                    System.Text.Json.JsonValueKind.False => "false",
                    System.Text.Json.JsonValueKind.Number => e.GetRawText(),
                    _ => null,
                };
            }
            return null;
        }

        public Guid? Id(string key) => Guid.TryParse(Value(key), out var g) && g != Guid.Empty ? g : null;

        public bool? Flag(string key) => bool.TryParse(Value(key), out var b) ? b : null;
    }

    /// <summary>
    /// A /page body: { pageIndex, pageSize, search, filters, orders }, flat or under grpcReq (AddFlatPageRequests).
    /// </summary>
    public sealed class RestPageBody
    {
        public CommonGetPageReqDto? grpcReq { get; set; }

        public CommonGetPageReqDto Request => grpcReq ?? new CommonGetPageReqDto();
    }

    /// <summary>A body that names one record by id ({ id }).</summary>
    public sealed record RestIdBody(Guid Id);

    /// <summary>A body that names several records ({ ids }).</summary>
    public sealed record RestIdsBody(List<string>? Ids)
    {
        public HashSet<Guid> Guids => (Ids ?? new()).Select(i => Guid.TryParse(i, out var g) ? g : Guid.Empty)
            .Where(g => g != Guid.Empty).ToHashSet();
    }
}
