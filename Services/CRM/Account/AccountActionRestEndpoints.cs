using CRM.Account.Features.SettingAccountActive.V1;
using CRM.Contact.Features.SettingContactActive.V1;
using CRM.Shared;
using CRM.Task.Features.GettingActivityPage.V1;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CRM.Accounts
{
    public sealed record SetActiveBody(Guid Id, bool Active, string? Reason, bool? LeftCompany, string? Details);

    /// <summary>
    /// <c>Accounts/v1/SetActive</c> POST { id, active, reason }: activates or deactivates an account (history keeps it).
    /// <c>Accounts/v1/lookup/getallbyids</c> POST { ids }: the names of these accounts ({ items: [{ id, text }] }).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Accounts/v1")]
    public class AccountActionRestEndpoints : RestControllerBase
    {
        private readonly CRM.Data.ApplicationDbContext _db;

        public AccountActionRestEndpoints(ILogger<AccountActionRestEndpoints> logger, CRM.Data.ApplicationDbContext db) : base(logger)
        {
            _db = db;
        }

        [HttpPost("SetActive")]
        public System.Threading.Tasks.Task<IResult> SetActive(string __tenant__, [FromBody] SetActiveBody body, CancellationToken ct) =>
            Send(new SetAccountActive(body.Id, body.Active, body.Active ? null : body.Reason), ct);

        [HttpPost("lookup/getallbyids")]
        public async System.Threading.Tasks.Task<IResult> NamesByIds(string __tenant__, [FromBody] RestIdsBody body, CancellationToken ct)
        {
            var ids = body.Guids;
            if (ids.Count == 0) return Results.Json(new { items = Array.Empty<object>() });
            var items = await _db.Set<CRM.Models.Account>().AsNoTracking()
                .Where(a => ids.Contains(a.Id))
                .Select(a => new { id = a.Id, text = a.Name })
                .ToListAsync(ct);
            return Results.Json(new { items });
        }

        /// <summary>
        /// The account picker's search (<c>crm-record-picker</c>): one page of accounts as { id, text }, searched and
        /// filtered by the page handler, so the user sees the accounts they may see.
        /// </summary>
        [HttpPost("lookup/page")]
        public System.Threading.Tasks.Task<IResult> LookupPage(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new CRM.Account.Features.GettingPageAccounts.V1.GetPageAccounts(null, body.Request.Search ?? "") { grpcReq = body.Request }, ct,
                page => System.Threading.Tasks.Task.FromResult<object?>(new
                {
                    items = page.Items.Select(a => new { id = a.Id, text = FirstText(a.Name, a.Description, a.Email) ?? "Unnamed Account" }).ToList(),
                    pageInfo = page.PageInfo,
                }));

        internal static string? FirstText(params string?[] values) => values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v))?.Trim();
    }

    /// <summary>
    /// <c>Contacts/v1/SetActive</c> POST { id, active, reason, leftCompany, details }; the contact picker's
    /// <c>lookup/page</c> and <c>lookup/getallbyids</c> ({ items: [{ id, text }] }).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Contacts/v1")]
    public class ContactActionRestEndpoints : RestControllerBase
    {
        public ContactActionRestEndpoints(ILogger<ContactActionRestEndpoints> logger) : base(logger) { }

        private static string ContactText(CRM.Contact.Features.ContactResult c) =>
            AccountActionRestEndpoints.FirstText(c.FullName, $"{c.FirstName} {c.LastName}", c.Email) ?? "Contact";

        [HttpPost("lookup/page")]
        public System.Threading.Tasks.Task<IResult> LookupPage(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new CRM.Contact.Features.GettingPageContacts.V1.GetPageContacts(null, body.Request.Search ?? "") { grpcReq = body.Request }, ct,
                page => System.Threading.Tasks.Task.FromResult<object?>(new
                {
                    items = page.Items.Select(c => new { id = c.Id, text = ContactText(c) }).ToList(),
                    pageInfo = page.PageInfo,
                }));

        /// <summary>The names of these contacts (the picker showing a value it holds), as Accounts/v1/lookup/getallbyids.</summary>
        [HttpPost("lookup/getallbyids")]
        public async System.Threading.Tasks.Task<IResult> NamesByIds(string __tenant__, [FromBody] RestIdsBody body,
            [FromServices] CRM.Data.ApplicationDbContext db, CancellationToken ct)
        {
            var ids = body.Guids;
            if (ids.Count == 0) return Results.Json(new { items = Array.Empty<object>() });
            var rows = await db.Set<CRM.Models.Contact>().AsNoTracking().Where(c => ids.Contains(c.Id))
                .Select(c => new { c.Id, c.FullName, c.FirstName, c.LastName, c.Email }).ToListAsync(ct);
            var items = rows.Select(c => new
            {
                id = c.Id,
                text = AccountActionRestEndpoints.FirstText(c.FullName, $"{c.FirstName} {c.LastName}", c.Email) ?? "Contact",
            }).ToList();
            return Results.Json(new { items });
        }

        [HttpPost("SetActive")]
        public System.Threading.Tasks.Task<IResult> SetActive(string __tenant__, [FromBody] SetActiveBody body, CancellationToken ct) =>
            Send(new SetContactActive(body.Id, body.Active, body.Active ? null : body.Reason, !body.Active && body.LeftCompany == true,
                body.Active ? null : body.Details), ct);
    }

    /// <summary><c>Tasks/v1/GetActivityPage</c> POST (a page body): tasks, calls and meetings in one list.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Tasks/v1")]
    public class ActivityPageRestEndpoint : RestControllerBase
    {
        public ActivityPageRestEndpoint(ILogger<ActivityPageRestEndpoint> logger) : base(logger) { }

        [HttpPost("GetActivityPage")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetActivityPage(body.Request), ct);
    }
}
