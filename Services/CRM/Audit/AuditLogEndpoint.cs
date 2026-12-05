using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace CRM.Audit
{
    /// <summary>
    /// The workspace's audit log, for its admins (CRM.Admin): a page of rows, newest first, and a CSV export with the
    /// same filters. The tenant is the URL's, which the tenant filter has matched to the caller's token; the context's
    /// tenant filter limits every query to it.
    /// </summary>
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/AuditLog/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Admin)]
    public class AuditLogEndpoint : ServiceControllerBase
    {
        public const int DefaultPageSize = 50;
        public const int MaxPageSize = 200;

        private readonly ApplicationDbContext _db;
        private readonly IAuditContext _audit;
        private readonly AuditOptions _options;

        public AuditLogEndpoint(ILogger<ServiceControllerBase> logger, ApplicationDbContext db, IAuditContext audit,
            IOptions<AuditOptions> options) : base(logger)
        {
            _db = db;
            _audit = audit;
            _options = options.Value;
        }

        /// <summary>GET AuditLog/v1?from&amp;to&amp;actorId&amp;action&amp;entityName&amp;entityId&amp;pageIndex&amp;pageSize</summary>
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> List(string __tenant__, [FromQuery] DateTimeOffset? from,
            [FromQuery] DateTimeOffset? to, [FromQuery] string? actorId, [FromQuery] string? action,
            [FromQuery] string? entityName, [FromQuery] string? entityId, [FromQuery] int? pageIndex,
            [FromQuery] int? pageSize, CancellationToken ct)
        {
            var (filter, errors) = new AuditLogFilter(from, to, actorId, action, entityName, entityId).Normalize();
            if (errors is not null) return Results.BadRequest(new ValidationProblemDetails(errors));

            // As the lists do: too small or none → the default size, too large → the most served; page 1 when none.
            var size = pageSize is null or <= 0 ? DefaultPageSize : Math.Min(pageSize.Value, MaxPageSize);
            var index = pageIndex is null or <= 0 ? 1 : pageIndex.Value;

            var query = filter!.Apply(_db.Set<AuditLog>().AsNoTracking());
            var total = await query.CountAsync(ct);
            var rows = await Newest(query).Skip((index - 1) * size).Take(size).ToListAsync(ct);

            Response.Headers.CacheControl = "no-store";
            return Results.Json(new AuditLogPage(rows.Select(AuditLogItem.From).ToList(), index, size, total,
                (int)Math.Ceiling(total / (double)size)));
        }

        /// <summary>
        /// GET AuditLog/v1/export with the same filters: CSV (UTF-8 BOM), one line per field change, newest first. More
        /// rows than <c>Audit:ExportMaxRows</c> → 400 <c>ExportTooLarge</c>. Each export is itself audited (Export, with
        /// the filters and the row count) before the file is sent; the export does not contain its own row.
        /// </summary>
        [HttpGet("export")]
        public async System.Threading.Tasks.Task<IResult> Export(string __tenant__, [FromQuery] DateTimeOffset? from,
            [FromQuery] DateTimeOffset? to, [FromQuery] string? actorId, [FromQuery] string? action,
            [FromQuery] string? entityName, [FromQuery] string? entityId, CancellationToken ct)
        {
            var (filter, errors) = new AuditLogFilter(from, to, actorId, action, entityName, entityId).Normalize();
            if (errors is not null) return Results.BadRequest(new ValidationProblemDetails(errors));

            // Rows written after this moment (the Export row below among them) are not part of this export.
            var asOf = DateTime.UtcNow;
            var query = filter!.Apply(_db.Set<AuditLog>().AsNoTracking()).Where(a => a.CreatedAt <= asOf);
            var count = await query.CountAsync(ct);
            if (count > _options.ExportMaxRows)
            {
                return Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: "ExportTooLarge",
                    detail: $"The filters match {count} audit rows; one export holds at most {_options.ExportMaxRows}. Narrow the date range or add filters.");
            }

            var changes = filter.AsChanges().Append(new AuditChange("rows", null, count.ToString())).ToList();
            var exportRow = AuditCapture.NewRow(AuditActions.Export, _audit.Current(), nameof(AuditLog), null, changes, DateTime.UtcNow);
            _db.Add(exportRow);
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Audit log export of {Count} rows by {UserId}", count, exportRow.ActorId);

            Response.Headers.CacheControl = "no-store";
            var rows = Newest(query.Where(a => a.Id != exportRow.Id)).AsAsyncEnumerable();
            return Results.Stream(stream => AuditCsv.WriteAsync(stream, rows, HttpContext.RequestAborted),
                "text/csv; charset=utf-8", $"audit-log-{asOf:yyyyMMdd-HHmmss}.csv");
        }

        private static IQueryable<AuditLog> Newest(IQueryable<AuditLog> rows) =>
            rows.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.Id);
    }
}
