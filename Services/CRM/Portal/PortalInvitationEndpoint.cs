using System.ComponentModel.DataAnnotations;
using BuildingBlocks.Tenancy;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Shared;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace CRM.Portal
{
    public sealed record PortalInvitationResponse(string UserId, Guid ContactId, string Email, string Status);

    /// <summary>
    /// <c>POST api/{tenant}/CRM/Contacts/v1/{contactId}/portal-invite</c> (staff): gives a contact portal access. The
    /// contact must be one the caller sees (the contact list's rule: own, reports', department's, ERP-synced; all for
    /// admins), else 404, as for a contact of another tenant. It needs an e-mail address (else 400).
    /// <list type="bullet">
    /// <item>No account yet: a PortalCustomer user is created (no password, e-mail unconfirmed) and invited â†’ 202 Invited.</item>
    /// <item>Already invited, not accepted: the invitation is sent again (the previous link stops working) â†’ 202 Invited.</item>
    /// <item>Already active for this contact â†’ 409 PortalUserActive.</item>
    /// <item>An unlinked portal user of this tenant with the contact's address: linked (and invited when it has no
    /// password yet) â†’ 200 Linked / 202 Invited.</item>
    /// <item>The address belongs to any other account (staff, another tenant, another contact) â†’ 409 EmailInUse.</item>
    /// </list>
    /// </summary>
    [Route("api/{__tenant__}/CRM/Contacts/v1/{contactId:guid}/portal-invite")]
    [ApiController]
    [Authorize(Policy = AuthPolicies.Staff)]
    public class PortalInvitationEndpoint : ServiceControllerBase
    {
        private readonly CRM.Data.ApplicationDbContext _db;
        private readonly AuthDbContext _auth;
        private readonly UserManager<AppUser> _users;
        private readonly IRecordVisibility _visibility;
        private readonly ICurrentTenantAndUserProvider _caller;
        private readonly ITenantRegistry _tenants;
        private readonly AccountRecoveryService _recovery;
        private readonly IAccountEmailSender _emails;

        public PortalInvitationEndpoint(ILogger<ServiceControllerBase> logger, CRM.Data.ApplicationDbContext db, AuthDbContext auth,
            UserManager<AppUser> users, IRecordVisibility visibility, ICurrentTenantAndUserProvider caller, ITenantRegistry tenants,
            AccountRecoveryService recovery, IAccountEmailSender emails) : base(logger)
        {
            _db = db;
            _auth = auth;
            _users = users;
            _visibility = visibility;
            _caller = caller;
            _tenants = tenants;
            _recovery = recovery;
            _emails = emails;
        }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Invite(string __tenant__, Guid contactId, CancellationToken ct)
        {
            var tenantId = _caller.GetCurrentTenantId();
            var visible = await _visibility.GetAsync(ct);
            // Tenant-filtered, then the contact list's visibility rule.
            var contact = await _db.Set<CRM.Models.Contact>().AsNoTracking()
                .VisibleTo(visible, c => c.OwnerId, c => c.ErpId != null)
                .Where(c => c.Id == contactId)
                .Select(c => new { c.Id, c.Email })
                .FirstOrDefaultAsync(ct);
            if (contact is null || string.IsNullOrWhiteSpace(tenantId))
            {
                return Fail(StatusCodes.Status404NotFound, "NotFound", "No such contact.");
            }
            var email = contact.Email?.Trim() ?? string.Empty;
            if (email.Length is 0 or > 256 || !new EmailAddressAttribute().IsValid(email))
            {
                return Fail(StatusCodes.Status400BadRequest, "ContactHasNoEmail", "The contact needs a valid e-mail address to be invited.");
            }

            var linkedId = await _auth.Users.AsNoTracking()
                .Where(u => u.ContactId == contactId && u.TenantId == tenantId && u.UserType == UserType.PortalCustomer)
                .Select(u => u.Id).FirstOrDefaultAsync(ct);
            AppUser user;
            if (linkedId is not null)
            {
                user = (await _users.FindByIdAsync(linkedId))!;
                if (IsActive(user))
                {
                    return Fail(StatusCodes.Status409Conflict, "PortalUserActive", "This contact already has portal access.");
                }
                await _users.UpdateSecurityStampAsync(user); // the previous invitation link stops working
            }
            else if (await _users.FindByEmailAsync(email) is { } existing)
            {
                if (existing.UserType != UserType.PortalCustomer || existing.TenantId != tenantId || existing.ContactId is not null)
                {
                    return Fail(StatusCodes.Status409Conflict, "EmailInUse", "This e-mail address already has an account.");
                }
                existing.ContactId = contactId;
                var linked = await _users.UpdateAsync(existing);
                if (!linked.Succeeded) throw new InvalidOperationException($"Linking portal user {existing.Id} failed: {Describe(linked)}");
                _logger.LogInformation("Portal: user {UserId} linked to contact {ContactId} by {StaffId}", existing.Id, contactId, _caller.GetCurrentUserId());
                if (IsActive(existing))
                {
                    return Results.Json(new PortalInvitationResponse(existing.Id, contactId, existing.Email!, "Linked"));
                }
                user = existing;
            }
            else
            {
                user = new AppUser
                {
                    UserName = email,
                    Email = email,
                    EmailConfirmed = false,
                    TenantId = tenantId,
                    UserType = UserType.PortalCustomer,
                    ContactId = contactId,
                };
                var created = await _users.CreateAsync(user); // no password until the invitation is accepted
                if (!created.Succeeded)
                {
                    if (created.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName"))
                    {
                        return Fail(StatusCodes.Status409Conflict, "EmailInUse", "This e-mail address already has an account.");
                    }
                    throw new InvalidOperationException($"Creating the portal user failed: {Describe(created)}");
                }
            }

            var tenant = await _tenants.FindAsync(tenantId, ct)
                ?? throw new InvalidOperationException($"Tenant {tenantId} is not in the registry.");
            var token = await _recovery.GenerateInvitationTokenAsync(user);
            await _emails.SendPortalInvitationAsync(user, tenant, token, ct);
            _logger.LogInformation("Portal: contact {ContactId} invited (user {UserId}) by {StaffId}", contactId, user.Id, _caller.GetCurrentUserId());
            return Results.Json(new PortalInvitationResponse(user.Id, contactId, user.Email!, "Invited"), statusCode: StatusCodes.Status202Accepted);
        }

        /// <summary>Accepted the invitation (or was set up another way): has a password and a confirmed e-mail.</summary>
        private static bool IsActive(AppUser user) => user.EmailConfirmed && user.PasswordHash is not null;

        private static string Describe(IdentityResult result) => string.Join("; ", result.Errors.Select(e => e.Description));

        private static IResult Fail(int status, string title, string detail) => Results.Problem(statusCode: status, title: title, detail: detail);
    }
}
