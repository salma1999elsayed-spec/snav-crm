using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Case.Features.CreatingCase.V1;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CRM.Portal
{
    /// <summary>
    /// The customer portal: <c>api/{tenant}/portal/v1/...</c>, for PortalCustomer tokens only (policy Portal; staff
    /// tokens get 403, no token 401). The tenant filter applies as everywhere (403 TenantMismatch / TenantInactive).
    /// Everything is limited to the caller's <see cref="PortalScope"/>: their contact and its account's records.
    /// A record outside it is a 404, never a 403, so the portal does not reveal other customers' records.
    /// </summary>
    [Route("api/{__tenant__}/portal/v1")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Portal)]
    public class PortalEndpoint : ServiceControllerBase
    {
        private static readonly string[] Priorities = { "Low", "Medium", "High" };

        private readonly PortalAccess _access;
        private readonly CRM.Data.ApplicationDbContext _db;

        public PortalEndpoint(ILogger<ServiceControllerBase> logger, PortalAccess access, CRM.Data.ApplicationDbContext db) : base(logger)
        {
            _access = access;
            _db = db;
        }

        /// <summary>The caller's contact and account.</summary>
        [HttpGet("me")]
        public async System.Threading.Tasks.Task<IResult> Me(string __tenant__, CancellationToken ct)
        {
            if (await _access.GetAsync(ct) is not { } scope) return NoAccess();
            var contact = await _db.Set<CRM.Models.Contact>().AsNoTracking().Where(c => c.Id == scope.ContactId)
                .Select(c => new PortalContactView(c.Id, c.FullName, c.Title, c.Email, c.Phone, c.Mobile)).SingleAsync(ct);
            var account = scope.AccountId is null ? null : await _db.Set<CRM.Models.Account>().AsNoTracking()
                .Where(a => a.Id == scope.AccountId)
                .Select(a => new PortalAccountView(a.Id, a.Name ?? a.Description, a.Email, a.Phone, a.Url, a.BillingStreet, a.BillingCity, a.BillingCountry))
                .FirstOrDefaultAsync(ct);
            return Results.Json(new PortalProfile(contact, account));
        }

        /// <summary>The account's cases (or the contact's own, without an account), newest first.</summary>
        [HttpGet("cases")]
        public async System.Threading.Tasks.Task<IResult> Cases(string __tenant__, CancellationToken ct)
        {
            if (await _access.GetAsync(ct) is not { } scope) return NoAccess();
            var cases = await CasesOf(scope).OrderByDescending(c => c.CreatedAt)
                .Select(c => new PortalCaseView(c.Id, c.Subject, c.Description, c.Status, c.Priority, c.Origin, c.CreatedAt, c.LastModified))
                .ToListAsync(ct);
            return Results.Json(cases);
        }

        [HttpGet("cases/{id:guid}")]
        public async System.Threading.Tasks.Task<IResult> GetCase(string __tenant__, Guid id, CancellationToken ct)
        {
            if (await _access.GetAsync(ct) is not { } scope) return NoAccess();
            var found = await CasesOf(scope).Where(c => c.Id == id)
                .Select(c => new PortalCaseView(c.Id, c.Subject, c.Description, c.Status, c.Priority, c.Origin, c.CreatedAt, c.LastModified))
                .FirstOrDefaultAsync(ct);
            return found is null ? NotFound("case") : Results.Json(found);
        }

        /// <summary>
        /// Opens a case for the caller's contact and account (origin "Portal", status "New"), through the normal case
        /// create; it is owned by the account's owner, so it reaches their team.
        /// </summary>
        [HttpPost("cases")]
        public async System.Threading.Tasks.Task<IResult> OpenCase(string __tenant__, [FromBody] PortalCreateCaseRequest request, CancellationToken ct)
        {
            if (await _access.GetAsync(ct) is not { } scope) return NoAccess();

            var errors = new Dictionary<string, string[]>();
            var subject = request.Subject?.Trim() ?? string.Empty;
            if (subject.Length is 0 or > 200) errors["subject"] = new[] { "A subject is required (at most 200 characters)." };
            if (request.Description?.Length > 4000) errors["description"] = new[] { "At most 4000 characters." };
            var priority = string.IsNullOrWhiteSpace(request.Priority) ? "Medium"
                : Priorities.FirstOrDefault(p => string.Equals(p, request.Priority.Trim(), StringComparison.OrdinalIgnoreCase));
            if (priority is null) errors["priority"] = new[] { $"One of: {string.Join(", ", Priorities)}." };
            if (errors.Count > 0) return Results.BadRequest(new ValidationProblemDetails(errors));

            var accountOwner = scope.AccountId is null ? null : await _db.Set<CRM.Models.Account>().AsNoTracking()
                .Where(a => a.Id == scope.AccountId).Select(a => a.OwnerId).FirstOrDefaultAsync(ct);
            var created = await Mediator.Send(new CreateCase(subject, request.Description?.Trim(), priority!, "New", "Portal",
                scope.AccountId, scope.ContactId, accountOwner), ct);
            _logger.LogInformation("Portal: case {CaseId} opened by portal user {UserId}", created.Id, scope.UserId);

            var view = await CasesOf(scope).AsNoTracking().Where(c => c.Id == created.Id)
                .Select(c => new PortalCaseView(c.Id, c.Subject, c.Description, c.Status, c.Priority, c.Origin, c.CreatedAt, c.LastModified))
                .SingleAsync(ct);
            return Results.Json(view, statusCode: StatusCodes.Status201Created);
        }

        /// <summary>The account's invoices, newest first (none without an account).</summary>
        [HttpGet("invoices")]
        public async System.Threading.Tasks.Task<IResult> Invoices(string __tenant__, CancellationToken ct)
        {
            if (await _access.GetAsync(ct) is not { } scope) return NoAccess();
            if (scope.AccountId is not { } accountId) return Results.Json(Array.Empty<PortalInvoiceView>());
            var invoices = await _db.Set<CRM.Models.Invoice>().AsNoTracking().Where(i => i.AccountId == accountId)
                .OrderByDescending(i => i.InvoiceDate)
                .Select(i => new PortalInvoiceView(i.Id, i.InvoiceNumber, i.InvoiceDate, i.DueDate, i.TotalAmount, i.Currency))
                .ToListAsync(ct);
            return Results.Json(invoices);
        }

        /// <summary>The caller's cases: their account's, or, without an account, their own contact's.</summary>
        private IQueryable<CRM.Models.Case> CasesOf(PortalScope scope) =>
            scope.AccountId is { } accountId
                ? _db.Set<CRM.Models.Case>().Where(c => c.AccountId == accountId)
                : _db.Set<CRM.Models.Case>().Where(c => c.ContactId == scope.ContactId);

        private static IResult NoAccess() => Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "PortalAccessUnavailable",
            detail: "This portal account is not linked to an active contact.");

        private static IResult NotFound(string what) => Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "NotFound",
            detail: $"No such {what}.");
    }
}
