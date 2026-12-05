using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Task;

/// <summary>
/// The records a task, call, meeting or email is about: who (the lead or the
/// contact) and what (WhatId: the opportunity or the case), and the account. Each is its own column
/// on the one row, so the activity shows on every one of those records' timelines without a copy.
/// </summary>
public readonly record struct ActivityRecordLinks(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? CaseId = null);

/// <summary>
/// Completes the records an activity is linked to, the way the activity's account is derived:
/// one logged on a contact or an opportunity belongs to its account too, and one logged on a
/// converted lead belongs to what the lead became (its account, contact and opportunity). So an
/// account's timeline holds its contacts' and opportunities' activities, and a lead's history,
/// also what was logged on it after it was converted, is on the records it became.
/// </summary>
public static class ActivityLinks
{
    public static async System.Threading.Tasks.Task<ActivityRecordLinks> CompleteAsync(
        ApplicationDbContext context, ActivityRecordLinks links, CancellationToken cancellationToken)
    {
        var lead = OrNull(links.LeadId);
        var contact = OrNull(links.ContactId);
        var account = OrNull(links.AccountId);
        var opportunity = OrNull(links.OpportunityId);
        var caseId = OrNull(links.CaseId);

        if (lead.HasValue)
        {
            var converted = await context.Set<CRM.Models.Lead>().AsNoTracking()
                .Where(l => l.Id == lead.Value && l.IsConverted)
                .Select(l => new { l.AccountId, l.ConvertedContactId, l.ConvertedOpportunityId })
                .FirstOrDefaultAsync(cancellationToken);
            if (converted is not null)
            {
                contact ??= converted.ConvertedContactId;
                opportunity ??= converted.ConvertedOpportunityId;
                // The account it became, over any other: the activity is on its contact and opportunity,
                // so it is on their account's timeline too.
                account = converted.AccountId ?? account;
            }
        }
        // One logged on a case is with the case's contact, and on its account: it was on the case alone.
        if (caseId.HasValue && (!contact.HasValue || !account.HasValue))
        {
            var onCase = await context.Set<CRM.Models.Case>().AsNoTracking()
                .Where(c => c.Id == caseId.Value)
                .Select(c => new { c.ContactId, c.AccountId })
                .FirstOrDefaultAsync(cancellationToken);
            if (onCase is not null)
            {
                contact ??= onCase.ContactId;
                account ??= onCase.AccountId;
            }
        }
        if (!account.HasValue && contact.HasValue)
        {
            account = await context.Set<CRM.Models.Contact>().AsNoTracking()
                .Where(c => c.Id == contact.Value).Select(c => c.AccountId).FirstOrDefaultAsync(cancellationToken);
        }
        if (!account.HasValue && opportunity.HasValue)
        {
            account = await context.Set<CRM.Models.Opportunity>().AsNoTracking()
                .Where(o => o.Id == opportunity.Value).Select(o => o.AccountId).FirstOrDefaultAsync(cancellationToken);
        }
        return new ActivityRecordLinks(lead, contact, account, opportunity, caseId);
    }

    private static Guid? OrNull(Guid? id) => id.HasValue && id.Value != Guid.Empty ? id : null;
}
