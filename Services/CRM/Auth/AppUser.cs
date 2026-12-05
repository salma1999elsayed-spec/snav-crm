using Microsoft.AspNetCore.Identity;

namespace CRM.Auth
{
    /// <summary>Who a user is to the API; decides which endpoints a token may reach (see the Phase 2 design, 2.2).</summary>
    public enum UserType
    {
        InternalStaff,
        PortalCustomer,
        SystemIntegration,
    }

    /// <summary>
    /// A sign-in identity (ASP.NET Core Identity, schema "auth"). One tenant per user for now: the token carries it as
    /// "tid". The user's CRM profile (manager, department, role) stays in CRM.UserManagement, linked by
    /// UserManagement.UserId = this Id (the token's "sub").
    /// </summary>
    public class AppUser : IdentityUser
    {
        public string TenantId { get; set; } = string.Empty;

        public UserType UserType { get; set; } = UserType.InternalStaff;

        public string? DisplayName { get; set; }

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        /// <summary>
        /// For a <see cref="UserType.PortalCustomer"/>: the CRM contact they are (CRM.Contact.Id in their tenant). Their
        /// portal shows that contact's account. Null for staff and integrations.
        /// </summary>
        public Guid? ContactId { get; set; }
    }
}
