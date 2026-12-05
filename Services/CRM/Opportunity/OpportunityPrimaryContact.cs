using Microsoft.EntityFrameworkCore;

namespace CRM.Opportunity;

using CRM.Data;

/// <summary>A contact's role on an opportunity, with the contact's name, as the opportunity's page lists it.</summary>
public record OpportunityContactRoleView(Guid Id, Guid ContactId, string ContactName, string Role, bool IsPrimary);

/// <summary>
/// The primary contact of a deal (OpportunityContactRole with IsPrimary): set when the
/// opportunity is created with one (from a contact's page, say), so its Contact Roles list it
/// instead of reading (0); and read back with the opportunity, the primary first.
/// </summary>
public static class OpportunityPrimaryContact
{
    public const string DefaultRole = "Decision Maker";

    /// <summary>Adds the contact as the deal's primary contact role; it must exist. Saved with the deal.</summary>
    public static async System.Threading.Tasks.Task AddAsync(ApplicationDbContext context, Guid opportunityId, Guid contactId, string? role,
        CancellationToken cancellationToken)
    {
        if (!await context.Set<CRM.Models.Contact>().AnyAsync(c => c.Id == contactId, cancellationToken))
        {
            throw new BuildingBlocks.Exceptions.ValidationException("The primary contact for this opportunity was not found.");
        }
        var others = await context.Set<CRM.Models.OpportunityContactRole>()
            .Where(r => r.OpportunityId == opportunityId && r.IsPrimary).ToListAsync(cancellationToken);
        others.ForEach(r => r.IsPrimary = false);
        await context.AddAsync(new CRM.Models.OpportunityContactRole(opportunityId, contactId,
            string.IsNullOrWhiteSpace(role) ? DefaultRole : role.Trim(), true), cancellationToken);
    }

    /// <summary>The deal's contact roles with each contact's name, the primary first.</summary>
    public static async Task<List<OpportunityContactRoleView>> ListAsync(ApplicationDbContext context, Guid opportunityId,
        CancellationToken cancellationToken)
    {
        var rows = await context.Set<CRM.Models.OpportunityContactRole>().AsNoTracking()
            .Where(r => r.OpportunityId == opportunityId)
            .Join(context.Set<CRM.Models.Contact>(), r => r.ContactId, c => c.Id,
                (r, c) => new { r.Id, r.ContactId, c.FullName, c.FirstName, c.LastName, r.Role, r.IsPrimary })
            .ToListAsync(cancellationToken);
        return rows
            .OrderByDescending(r => r.IsPrimary)
            .Select(r => new OpportunityContactRoleView(r.Id, r.ContactId,
                r.FullName ?? ((r.FirstName ?? "") + " " + (r.LastName ?? "")).Trim(), r.Role ?? "", r.IsPrimary))
            .ToList();
    }
}
