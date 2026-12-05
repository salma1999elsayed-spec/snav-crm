using CRM.Shared;

namespace CRM.ListView
{
    /// <summary>
    /// Who may change a saved list view: its owner, or a CRM admin. A view without a real owner (legacy "0" or empty,
    /// from before sign-in was required) can only be changed by an admin; anyone else gets 403, never a 500.
    /// </summary>
    public static class ListViewOwnership
    {
        public static bool CanChange(CRM.Models.ListView view, VisibleOwners caller) =>
            caller.All
            || (caller.UserId is not null
                && VisibleOwners.IsRealUserId(view.OwnerId)
                && string.Equals(view.OwnerId!.Trim(), caller.UserId, StringComparison.OrdinalIgnoreCase));
    }
}
