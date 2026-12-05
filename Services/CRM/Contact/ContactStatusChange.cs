using CRM.Data;
using CRM.RecordHistory;

namespace CRM.Contact;

/// <summary>
/// A contact's status: Active, Inactive or Left Company. Changing it to
/// Inactive or Left Company needs a reason; changing it back to Active clears the reason and keeps
/// everything else (activities, campaigns, history). Every change goes in the contact's Record
/// History, old and new status and the reason, and stamps LastModified/LastModifiedBy.
///
/// Used by UpdateContact (the status travels on the standard update) and SetContactActive, so both
/// apply the same rules. Runs before the caller's SaveChanges: the change and its history are
/// saved together or not at all.
/// </summary>
public static class ContactStatusChange
{
    public const string Active = "Active";
    public const string Inactive = "Inactive";
    public const string LeftCompany = "Left Company";

    public static readonly string[] All = { Active, Inactive, LeftCompany };

    public const int ReasonMaxLength = 250;
    public const int DetailsMaxLength = 500;

    /// <summary>The status named, spelled as stored; null when none is given. An unknown one is refused.</summary>
    public static string? Parse(string? status)
    {
        var text = (status ?? "").Trim();
        if (text.Length == 0) return null;
        var compact = text.Replace(" ", "").Replace("_", "");
        return All.FirstOrDefault(s => string.Equals(s.Replace(" ", ""), compact, StringComparison.OrdinalIgnoreCase))
            ?? throw new BuildingBlocks.Exceptions.ValidationException(
                $"\"{text}\" is not a contact status. Use Active, Inactive or Left Company.");
    }

    /// <summary>Applies the status, its reason and optional details to the contact. False when nothing changed.</summary>
    public static bool Apply(ApplicationDbContext context, CRM.Models.Contact contact, string status, string? reason, string? details, string? userId)
    {
        var newReason = status == Active ? null : (reason ?? "").Trim();
        var newDetails = status == Active || string.IsNullOrWhiteSpace(details) ? null : details.Trim();
        if (status != Active && string.IsNullOrEmpty(newReason))
        {
            throw new BuildingBlocks.Exceptions.ValidationException($"Say why the contact is {status}.");
        }
        if (newReason is { Length: > ReasonMaxLength })
        {
            throw new BuildingBlocks.Exceptions.ValidationException($"The reason can be at most {ReasonMaxLength} characters.");
        }
        if (newDetails is { Length: > DetailsMaxLength })
        {
            throw new BuildingBlocks.Exceptions.ValidationException($"The details can be at most {DetailsMaxLength} characters.");
        }

        var oldStatus = string.IsNullOrWhiteSpace(contact.Status) ? Active : contact.Status;
        var oldReason = string.IsNullOrWhiteSpace(contact.DeactivationReason) ? null : contact.DeactivationReason;
        var oldDetails = string.IsNullOrWhiteSpace(contact.StatusDetails) ? null : contact.StatusDetails;
        if (oldStatus == status && oldReason == newReason && oldDetails == newDetails) return false;

        RecordHistoryLog.Track(context, HistoryEntities.Contact, contact.Id, HistoryFields.Status, oldStatus, status, userId);
        RecordHistoryLog.Track(context, HistoryEntities.Contact, contact.Id, HistoryFields.StatusReason, oldReason, newReason, userId);
        RecordHistoryLog.Track(context, HistoryEntities.Contact, contact.Id, HistoryFields.StatusDetails, oldDetails, newDetails, userId);

        var now = DateTime.UtcNow;
        contact.Status = status;
        contact.DeactivationReason = newReason;
        contact.StatusDetails = newDetails;
        if (status == Active)
        {
            contact.DeactivatedAt = null;
            contact.DeactivatedBy = null;
        }
        else if (oldStatus != status || contact.DeactivatedAt is null)
        {
            // Since when it is in this status; a reason corrected later keeps the date.
            contact.DeactivatedAt = now;
            contact.DeactivatedBy = userId;
        }
        contact.LastModified = now;
        contact.LastModifiedBy = string.IsNullOrWhiteSpace(userId) ? contact.LastModifiedBy : userId;
        return true;
    }
}
