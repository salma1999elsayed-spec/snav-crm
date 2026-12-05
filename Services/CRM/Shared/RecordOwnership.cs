using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace CRM.Shared
{
    /// <summary>
    /// A record with an owner: the user it belongs to, whose team sees it (see <see cref="RecordVisibility"/>).
    /// Null means nobody owns it (system or seed data, or an ERP row nobody took over), so only admins see it, apart
    /// from the per-entity exceptions such as ERP-synced accounts and contacts.
    /// </summary>
    public interface IHasOwner
    {
        string? OwnerId { get; set; }
    }

    public static class RecordOwnership
    {
        /// <summary>
        /// Gives each new owned record an owner when the handler set none: its creator (CreatedBy), else the
        /// signed-in user. Never "0", empty or the empty GUID: then the record stays unowned (null).
        /// </summary>
        public static void StampNewOwners(ChangeTracker changeTracker, string? currentUserId)
        {
            foreach (var entry in changeTracker.Entries<IHasOwner>())
            {
                if (entry.State != Microsoft.EntityFrameworkCore.EntityState.Added)
                {
                    continue;
                }

                var owner = entry.Entity.OwnerId?.Trim();
                if (VisibleOwners.IsRealUserId(owner))
                {
                    entry.Entity.OwnerId = owner;
                    continue;
                }

                var createdBy = entry.Property("CreatedBy").CurrentValue as string;
                entry.Entity.OwnerId = VisibleOwners.IsRealUserId(createdBy) ? createdBy!.Trim()
                    : VisibleOwners.IsRealUserId(currentUserId) ? currentUserId!.Trim()
                    : null;
            }
        }
    }
}
