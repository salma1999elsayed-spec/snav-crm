using BuildingBlocks.Web;
using CRM.Auth;
using Microsoft.EntityFrameworkCore;

namespace CRM.Portal
{
    /// <summary>What a portal user may see: their own contact, and that contact's account (null when it has none).</summary>
    public sealed record PortalScope(string UserId, Guid ContactId, Guid? AccountId);

    /// <summary>
    /// Resolves the signed-in portal user's scope on every request, from the server's records rather than the token:
    /// the Identity user (by "sub") must still exist, be a PortalCustomer of this tenant, have accepted their invitation
    /// (e-mail confirmed), not be locked out and be
    /// linked to a contact of this tenant. Moving the contact to another account, unlinking or locking the user takes
    /// effect at once. Null when any of that fails.
    /// </summary>
    public sealed class PortalAccess
    {
        private readonly AuthDbContext _auth;
        private readonly CRM.Data.ApplicationDbContext _db;
        private readonly ICurrentTenantAndUserProvider _caller;
        private PortalScope? _scope;
        private bool _resolved;

        public PortalAccess(AuthDbContext auth, CRM.Data.ApplicationDbContext db, ICurrentTenantAndUserProvider caller)
        {
            _auth = auth;
            _db = db;
            _caller = caller;
        }

        public async System.Threading.Tasks.Task<PortalScope?> GetAsync(CancellationToken ct)
        {
            if (_resolved) return _scope;
            _resolved = true;

            var userId = _caller.GetCurrentUserId();
            var tenantId = _caller.GetCurrentTenantId();
            if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(tenantId)) return null;

            var user = await _auth.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.TenantId, u.UserType, u.ContactId, u.LockoutEnd, u.EmailConfirmed })
                .FirstOrDefaultAsync(ct);
            // EmailConfirmed: an invited user has access once they accepted the invitation.
            if (user is null || user.UserType != UserType.PortalCustomer || user.TenantId != tenantId || user.ContactId is null
                || !user.EmailConfirmed || user.LockoutEnd > DateTimeOffset.UtcNow)
            {
                return null;
            }

            // Tenant-filtered: a contact of another tenant is not found.
            var contact = await _db.Set<CRM.Models.Contact>().AsNoTracking()
                .Where(c => c.Id == user.ContactId).Select(c => new { c.Id, c.AccountId }).FirstOrDefaultAsync(ct);
            return _scope = contact is null ? null : new PortalScope(userId, contact.Id, contact.AccountId);
        }
    }

    // ---- what the portal shows: only these fields, never the CRM's internal ones (owners, notes, ERP data) ----

    public sealed record PortalContactView(Guid Id, string? FullName, string? Title, string? Email, string? Phone, string? Mobile);

    public sealed record PortalAccountView(Guid Id, string? Name, string? Email, string? Phone, string? Url,
        string? BillingStreet, string? BillingCity, string? BillingCountry);

    public sealed record PortalProfile(PortalContactView Contact, PortalAccountView? Account);

    public sealed record PortalCaseView(Guid Id, string Subject, string? Description, string Status, string Priority, string? Origin,
        DateTime CreatedAt, DateTime? LastModified);

    public sealed record PortalInvoiceView(Guid Id, string InvoiceNumber, DateTime InvoiceDate, DateTime DueDate, decimal TotalAmount, string? Currency);

    public sealed record PortalCreateCaseRequest(string? Subject, string? Description, string? Priority);
}
