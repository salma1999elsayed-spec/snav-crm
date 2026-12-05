using CRM.Data;
using CRM.Contact.Features;
using Microsoft.EntityFrameworkCore;

namespace CRM.Contact;

/// <summary>
/// "Reports To": a contact's manager, another contact of the same account.
/// A contact cannot report to itself, nor to someone who reports to it (the hierarchy cannot loop).
/// </summary>
public static class ContactReportsTo
{
    /// <summary>How far up a chain is followed when looking for a loop.</summary>
    private const int MaxDepth = 100;

    /// <summary>
    /// The manager to store for a contact: the one asked for once it passes the rules, none when
    /// clear is asked, else the current one, which is dropped when the contact moved to another
    /// account than its manager's.
    /// </summary>
    public static async System.Threading.Tasks.Task<Guid?> ResolveAsync(ApplicationDbContext context, Guid contactId, Guid? accountId,
        Guid? requested, bool clear, Guid? current, CancellationToken cancellationToken)
    {
        if (clear) { return null; }
        if (requested is not { } managerId || managerId == Guid.Empty)
        {
            if (current is not { } kept) { return null; }
            var keptAccount = await context.Set<CRM.Models.Contact>().AsNoTracking().Where(x => x.Id == kept)
                .Select(x => new { x.AccountId }).FirstOrDefaultAsync(cancellationToken);
            return keptAccount is not null && SameAccount(accountId, keptAccount.AccountId) ? kept : null;
        }
        if (managerId == contactId)
        {
            throw new BuildingBlocks.Exceptions.ValidationException("A contact cannot report to itself.");
        }
        var manager = await context.Set<CRM.Models.Contact>().AsNoTracking().Where(x => x.Id == managerId)
            .Select(x => new { x.AccountId }).FirstOrDefaultAsync(cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.ValidationException("The Reports To contact was not found.");
        if (!SameAccount(accountId, manager.AccountId))
        {
            throw new BuildingBlocks.Exceptions.ValidationException("Reports To must be a contact of the same account.");
        }
        // Up the manager's chain: reaching this contact means it would report to its own report.
        var next = (Guid?)managerId;
        for (var depth = 0; next.HasValue && depth < MaxDepth; depth++)
        {
            if (next.Value == contactId)
            {
                throw new BuildingBlocks.Exceptions.ValidationException("Reports To cannot be one of this contact's own reports.");
            }
            var id = next.Value;
            next = await context.Set<CRM.Models.Contact>().AsNoTracking().Where(x => x.Id == id)
                .Select(x => x.ReportsToId).FirstOrDefaultAsync(cancellationToken);
        }
        return managerId;
    }

    /// <summary>A contact with no account can report to anyone; one with an account, to a contact of that account.</summary>
    private static bool SameAccount(Guid? accountId, Guid? managerAccountId) =>
        !accountId.HasValue || accountId == managerAccountId;

    /// <summary>The managers' names on the contacts read, in one query.</summary>
    public static async System.Threading.Tasks.Task FillNamesAsync(ApplicationDbContext context, IEnumerable<ContactResult> contacts, CancellationToken cancellationToken)
    {
        var rows = contacts.Where(c => Guid.TryParse(c.ReportsToId, out _)).ToList();
        if (rows.Count == 0) { return; }
        var ids = rows.Select(c => Guid.Parse(c.ReportsToId!)).Distinct().ToList();
        var names = await context.Set<CRM.Models.Contact>().AsNoTracking().Where(x => ids.Contains(x.Id))
            .Select(x => new { x.Id, x.FullName, x.FirstName, x.LastName })
            .ToDictionaryAsync(x => x.Id, x => x.FullName ?? ((x.FirstName ?? "") + " " + (x.LastName ?? "")).Trim(), cancellationToken);
        foreach (var row in rows)
        {
            row.ReportsToName = names.TryGetValue(Guid.Parse(row.ReportsToId!), out var name) ? name : null;
        }
    }

    /// <summary>A contact about to be deleted no longer manages anyone.</summary>
    public static async System.Threading.Tasks.Task ReleaseReportsAsync(ApplicationDbContext context, Guid contactId, CancellationToken cancellationToken)
    {
        var reports = await context.Set<CRM.Models.Contact>().Where(x => x.ReportsToId == contactId).ToListAsync(cancellationToken);
        foreach (var report in reports) { report.ReportsToId = null; }
    }
}
