using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Account;

/// <summary>
/// An account's business address reaching its contacts. A contact created on an account takes its
/// billing address as its mailing address; when the account's billing address changes, the contacts
/// that still have it (the old one, part for part) or none at all take the new one. A contact with an
/// address of its own (working from another office, a home address) keeps it, and nothing flows the
/// other way: a contact's address, email, mobile or title never changes the account.
/// </summary>
public static class AccountAddressSync
{
    /// <summary>The account's contacts that follow its billing address, given the new address. Returns how many moved.</summary>
    public static async System.Threading.Tasks.Task<int> ApplyAsync(ApplicationDbContext context, CRM.Models.Account before,
        CRM.Models.Account after, string? userId, CancellationToken cancellationToken)
    {
        var oldAddress = Billing(before);
        var newAddress = Billing(after);
        if (Same(oldAddress, newAddress)) return 0;
        // A billing address emptied on the account leaves its contacts' addresses as they are.
        if (newAddress.All(string.IsNullOrWhiteSpace)) return 0;

        var accountId = before.Id;
        var contacts = await context.Set<CRM.Models.Contact>().Where(c => c.AccountId == accountId).ToListAsync(cancellationToken);
        var moved = 0;
        var now = DateTime.UtcNow;
        foreach (var contact in contacts)
        {
            var mailing = new[] { contact.MailingStreet, contact.MailingCity, contact.MailingState, contact.MailingZip, contact.MailingCountry };
            var follows = mailing.All(string.IsNullOrWhiteSpace) || Same(mailing, oldAddress);
            if (!follows) continue;
            contact.MailingStreet = newAddress[0];
            contact.MailingCity = newAddress[1];
            contact.MailingState = newAddress[2];
            contact.MailingZip = newAddress[3];
            contact.MailingCountry = newAddress[4];
            contact.LastModified = now;
            contact.LastModifiedBy = string.IsNullOrWhiteSpace(userId) ? "0" : userId;
            moved++;
        }
        return moved;
    }

    /// <summary>A new contact given no address takes its account's billing address.</summary>
    public static async System.Threading.Tasks.Task FillNewContactAsync(ApplicationDbContext context, CRM.Models.Contact contact,
        CancellationToken cancellationToken)
    {
        if (!contact.AccountId.HasValue) return;
        var mailing = new[] { contact.MailingStreet, contact.MailingCity, contact.MailingState, contact.MailingZip, contact.MailingCountry };
        if (!mailing.All(string.IsNullOrWhiteSpace)) return;
        var accountId = contact.AccountId.Value;
        var account = await context.Set<CRM.Models.Account>().AsNoTracking().Where(a => a.Id == accountId)
            .Select(a => new { a.BillingStreet, a.BillingCity, a.BillingState, a.BillingZip, a.BillingCountry })
            .FirstOrDefaultAsync(cancellationToken);
        if (account is null) return;
        var billing = new[] { account.BillingStreet, account.BillingCity, account.BillingState, account.BillingZip, account.BillingCountry };
        if (billing.All(string.IsNullOrWhiteSpace)) return;
        contact.MailingStreet = billing[0];
        contact.MailingCity = billing[1];
        contact.MailingState = billing[2];
        contact.MailingZip = billing[3];
        contact.MailingCountry = billing[4];
    }

    private static string?[] Billing(CRM.Models.Account a)
        => new[] { a.BillingStreet, a.BillingCity, a.BillingState, a.BillingZip, a.BillingCountry };

    /// <summary>Part for part, ignoring case and spaces around; an empty part matches an empty one.</summary>
    private static bool Same(string?[] a, string?[] b)
        => a.Zip(b).All(p => string.Equals((p.First ?? "").Trim(), (p.Second ?? "").Trim(), StringComparison.OrdinalIgnoreCase));
}
