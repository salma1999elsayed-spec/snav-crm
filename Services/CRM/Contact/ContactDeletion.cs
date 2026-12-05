using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Contact;

/// <summary>
/// What deleting a contact does to the records that point at it. A contact on open cases, on
/// the contact roles of open opportunities, or with meetings still to come is not deleted: the
/// user is told to reassign, close or cancel them first. Everything else lets it go: its
/// activities, emails, closed cases, files and the account's primary contact keep their record
/// and lose the link; its campaign memberships, meeting invitations, labels, notes, contact roles
/// on closed deals and past meetings (the Meetings page's, which cannot be without a contact) go
/// with it. The database refused the delete before ("An error occurred while saving the entity
/// changes"), as none of these links is cascaded; a Meetings-page meeting still did.
/// </summary>
public static class ContactDeletion
{
    /// <summary>Refuses the delete, in words the user can act on, while open cases or opportunities need the contact.</summary>
    public static async System.Threading.Tasks.Task EnsureCanDeleteAsync(ApplicationDbContext context, Guid contactId, CancellationToken cancellationToken)
    {
        var openCases = await context.Set<CRM.Models.Case>()
            .CountAsync(c => c.ContactId == contactId && c.Status != "Closed", cancellationToken);
        var openOpportunities = await context.Set<CRM.Models.OpportunityContactRole>()
            .Where(r => r.ContactId == contactId)
            .Select(r => r.OpportunityId).Distinct()
            .CountAsync(id => context.Set<CRM.Models.Opportunity>().Any(o => o.Id == id
                && (o.OpportunityStage == null || o.OpportunityStage.Description == null || !o.OpportunityStage.Description.StartsWith("Closed"))), cancellationToken);
        var now = DateTime.UtcNow;
        var upcomingMeetings = await context.Set<CRM.Meeting.Models.Meeting>()
            .CountAsync(m => m.ContactId == contactId && m.To >= now, cancellationToken);
        if (openCases == 0 && openOpportunities == 0 && upcomingMeetings == 0) { return; }

        var parts = new[]
        {
            openOpportunities > 0 ? $"{openOpportunities} open {(openOpportunities == 1 ? "opportunity" : "opportunities")}" : null,
            openCases > 0 ? $"{openCases} open {(openCases == 1 ? "case" : "cases")}" : null,
            upcomingMeetings > 0 ? $"{upcomingMeetings} upcoming {(upcomingMeetings == 1 ? "meeting" : "meetings")}" : null,
        }.Where(s => s is not null).ToList();
        var linked = parts.Count > 1 ? string.Join(", ", parts.Take(parts.Count - 1)) + " and " + parts[^1] : parts[0];
        throw new BuildingBlocks.Exceptions.ConflictException(
            $"Cannot delete this contact because {linked} {(openCases + openOpportunities + upcomingMeetings == 1 ? "is" : "are")} linked to it. " +
            "Please reassign or close the open records, and cancel or move the meetings, first.");
    }

    /// <summary>Lets go of every link to the contact, so the delete goes through.</summary>
    public static async System.Threading.Tasks.Task ReleaseAsync(ApplicationDbContext context, Guid contactId, CancellationToken cancellationToken)
    {
        // History stays, on the account or opportunity it is also linked to.
        foreach (var task in await context.Set<CRM.Models.Task>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken)) { task.ContactId = null; }
        foreach (var meeting in await context.Set<CRM.Models.Activity>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken)) { meeting.ContactId = null; }
        foreach (var email in await context.Set<CRM.Models.EmailMessage>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken)) { email.ContactId = null; }
        foreach (var file in await context.Set<CRM.Models.Attachment>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken)) { file.ContactId = null; }
        foreach (var closed in await context.Set<CRM.Models.Case>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken)) { closed.ContactId = null; }
        foreach (var account in await context.Set<CRM.Models.Account>().Where(x => x.PrimaryContactId == contactId).ToListAsync(cancellationToken)) { account.PrimaryContactId = null; }
        foreach (var lead in await context.Set<CRM.Models.Lead>().Where(x => x.ConvertedContactId == contactId).ToListAsync(cancellationToken)) { lead.ConvertedContactId = null; }

        // What belongs to the contact alone goes with it.
        context.RemoveRange(await context.Set<CRM.Models.ActivityContactAttendee>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken));
        context.RemoveRange(await context.Set<CRM.Models.CampaignMember>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken));
        context.RemoveRange(await context.Set<CRM.Models.LabelAssignment>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken));
        context.RemoveRange(await context.Set<CRM.Models.Note>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken));
        context.RemoveRange(await context.Set<CRM.Models.OpportunityContactRole>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken));
        // A Meetings-page meeting cannot be without its contact; the ones still to come refused the delete above.
        context.RemoveRange(await context.Set<CRM.Meeting.Models.Meeting>().Where(x => x.ContactId == contactId).ToListAsync(cancellationToken));

        // Whoever reported to this contact no longer does (the link is not cascaded).
        await ContactReportsTo.ReleaseReportsAsync(context, contactId, cancellationToken);
    }
}
