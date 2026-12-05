using App.Grpc.Protobuf.Common.v1.DTO;
using CRM.Data;
using Google.Protobuf.Collections;
using Microsoft.EntityFrameworkCore;

namespace CRM.Task;

/// <summary>The record a timeline read asks for: one of a lead, contact, account, opportunity or case.</summary>
public readonly record struct RecordActivityLinks(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? CaseId)
{
    public bool Any => LeadId.HasValue || ContactId.HasValue || AccountId.HasValue || OpportunityId.HasValue || CaseId.HasValue;
}

/// <summary>What a converted lead became, for its activities.</summary>
public readonly record struct ConvertedLead(Guid Id, Guid? ContactId, Guid? AccountId, Guid? OpportunityId);

/// <summary>
/// A record page's timeline reads its tasks, meetings and emails page by page, filtered by the
/// record's id. The generic ApplyFilters skips nullable Guid columns (LeadId, ContactId, AccountId,
/// OpportunityId, CaseId), so those filters did nothing: the page got the newest rows of every
/// record and kept its own, and a record's older activities fell outside the page.
///
/// Here the record filters are applied by hand, and a contact, account or opportunity also gets the
/// activities of the leads converted into it (Lead.ConvertedContactId, Lead.AccountId,
/// Lead.ConvertedOpportunityId), each row read back carrying what its lead became. A converted lead's
/// history is on the account, the contact and the opportunity alike, from the one row the lead keeps,
/// including rows converted before conversion linked them.
/// </summary>
public static class RecordActivityFilter
{
    private static readonly string[] Keys = { "LeadId", "ContactId", "AccountId", "OpportunityId", "CaseId" };

    /// <summary>The record ids among the filters, whatever their case ("contactId" or "ContactId").</summary>
    public static RecordActivityLinks Read(MapField<string, CommonPropFilterItemDto>? filters)
    {
        Guid? Of(string key)
        {
            if (filters is null) { return null; }
            var hit = filters.FirstOrDefault(f => string.Equals(f.Key, key, StringComparison.OrdinalIgnoreCase));
            return hit.Value is not null && Guid.TryParse(hit.Value.Value, out var id) && id != Guid.Empty ? id : null;
        }
        return new RecordActivityLinks(Of("LeadId"), Of("ContactId"), Of("AccountId"), Of("OpportunityId"), Of("CaseId"));
    }

    /// <summary>The filters without the record ones, for ApplyFilters.</summary>
    public static MapField<string, CommonPropFilterItemDto> WithoutRecordKeys(MapField<string, CommonPropFilterItemDto>? filters)
    {
        var rest = new MapField<string, CommonPropFilterItemDto>();
        if (filters is null) { return rest; }
        foreach (var f in filters)
        {
            if (!Keys.Any(k => string.Equals(k, f.Key, StringComparison.OrdinalIgnoreCase))) { rest.Add(f.Key, f.Value); }
        }
        return rest;
    }

    /// <summary>The leads converted into the contact, account or opportunity asked for.</summary>
    public static IQueryable<Guid> LeadsConvertedInto(ApplicationDbContext context, RecordActivityLinks links)
    {
        var leads = context.Set<CRM.Models.Lead>().Where(l => l.IsConverted);
        if (links.ContactId.HasValue) { return leads.Where(l => l.ConvertedContactId == links.ContactId.Value).Select(l => l.Id); }
        if (links.OpportunityId.HasValue) { return leads.Where(l => l.ConvertedOpportunityId == links.OpportunityId.Value).Select(l => l.Id); }
        if (links.AccountId.HasValue) { return leads.Where(l => l.AccountId == links.AccountId.Value).Select(l => l.Id); }
        return leads.Where(l => false).Select(l => l.Id);
    }

    /// <summary>
    /// The contacts and opportunities of the account asked for. An activity logged on one of them is the
    /// account's too (it rolls a contact's and an opportunity's activities up to the account):
    /// a row written before ActivityLinks filled AccountId in, or a meeting the contact is only invited
    /// to, carries the contact or the opportunity alone, and the account's timeline left it out.
    /// </summary>
    public static (IQueryable<Guid> Contacts, IQueryable<Guid> Opportunities) ChildrenOf(ApplicationDbContext context, RecordActivityLinks links)
    {
        var account = links.AccountId ?? Guid.Empty;
        return (
            context.Set<CRM.Models.Contact>().Where(c => links.AccountId.HasValue && c.AccountId == account).Select(c => c.Id),
            context.Set<CRM.Models.Opportunity>().Where(o => links.AccountId.HasValue && o.AccountId == account).Select(o => o.Id));
    }

    public static IQueryable<CRM.Models.Task> Apply(IQueryable<CRM.Models.Task> query, ApplicationDbContext context, RecordActivityLinks links)
    {
        var converted = LeadsConvertedInto(context, links);
        var (contacts, opportunities) = ChildrenOf(context, links);
        if (links.LeadId.HasValue) { query = query.Where(x => x.LeadId == links.LeadId.Value); }
        if (links.ContactId.HasValue) { query = query.Where(x => x.ContactId == links.ContactId.Value || (x.LeadId != null && converted.Contains(x.LeadId.Value))); }
        if (links.AccountId.HasValue)
        {
            query = query.Where(x => x.AccountId == links.AccountId.Value
                || (x.LeadId != null && converted.Contains(x.LeadId.Value))
                || (x.ContactId != null && contacts.Contains(x.ContactId.Value))
                || (x.OpportunityId != null && opportunities.Contains(x.OpportunityId.Value)));
        }
        if (links.OpportunityId.HasValue) { query = query.Where(x => x.OpportunityId == links.OpportunityId.Value || (x.LeadId != null && converted.Contains(x.LeadId.Value))); }
        if (links.CaseId.HasValue) { query = query.Where(x => x.CaseId == links.CaseId.Value); }
        return query;
    }

    /// <summary>
    /// A meeting is a lead's or a contact's through its own column or an attendee row: meetings logged
    /// before Activity carried LeadId / ContactId, and the contact conversion added, are attendee rows only.
    /// </summary>
    public static IQueryable<CRM.Models.Activity> Apply(IQueryable<CRM.Models.Activity> query, ApplicationDbContext context, RecordActivityLinks links)
    {
        var converted = LeadsConvertedInto(context, links);
        var leadAttendees = context.Set<CRM.Models.ActivityLeadAttendee>();
        var contactAttendees = context.Set<CRM.Models.ActivityContactAttendee>();
        var (contacts, opportunities) = ChildrenOf(context, links);
        if (links.LeadId.HasValue)
        {
            query = query.Where(x => x.LeadId == links.LeadId.Value
                || leadAttendees.Any(a => a.ActivityId == x.Id && a.LeadId == links.LeadId.Value));
        }
        if (links.ContactId.HasValue)
        {
            query = query.Where(x => x.ContactId == links.ContactId.Value
                || contactAttendees.Any(a => a.ActivityId == x.Id && a.ContactId == links.ContactId.Value)
                || (x.LeadId != null && converted.Contains(x.LeadId.Value))
                || leadAttendees.Any(a => a.ActivityId == x.Id && a.LeadId != null && converted.Contains(a.LeadId.Value)));
        }
        if (links.AccountId.HasValue)
        {
            query = query.Where(x => x.AccountId == links.AccountId.Value
                || (x.LeadId != null && converted.Contains(x.LeadId.Value))
                || leadAttendees.Any(a => a.ActivityId == x.Id && a.LeadId != null && converted.Contains(a.LeadId.Value))
                || (x.ContactId != null && contacts.Contains(x.ContactId.Value))
                || (x.OpportunityId != null && opportunities.Contains(x.OpportunityId.Value))
                || contactAttendees.Any(a => a.ActivityId == x.Id && a.ContactId != null && contacts.Contains(a.ContactId.Value)));
        }
        if (links.OpportunityId.HasValue)
        {
            query = query.Where(x => x.OpportunityId == links.OpportunityId.Value
                || (x.LeadId != null && converted.Contains(x.LeadId.Value))
                || leadAttendees.Any(a => a.ActivityId == x.Id && a.LeadId != null && converted.Contains(a.LeadId.Value)));
        }
        if (links.CaseId.HasValue) { query = query.Where(x => x.CaseId == links.CaseId.Value); }
        return query;
    }

    public static IQueryable<CRM.Models.EmailMessage> Apply(IQueryable<CRM.Models.EmailMessage> query, ApplicationDbContext context, RecordActivityLinks links)
    {
        var converted = LeadsConvertedInto(context, links);
        var (contacts, opportunities) = ChildrenOf(context, links);
        if (links.LeadId.HasValue) { query = query.Where(x => x.LeadId == links.LeadId.Value); }
        if (links.ContactId.HasValue) { query = query.Where(x => x.ContactId == links.ContactId.Value || (x.LeadId != null && converted.Contains(x.LeadId.Value))); }
        if (links.AccountId.HasValue)
        {
            query = query.Where(x => x.AccountId == links.AccountId.Value
                || (x.LeadId != null && converted.Contains(x.LeadId.Value))
                || (x.ContactId != null && contacts.Contains(x.ContactId.Value))
                || (x.OpportunityId != null && opportunities.Contains(x.OpportunityId.Value)));
        }
        if (links.OpportunityId.HasValue) { query = query.Where(x => x.OpportunityId == links.OpportunityId.Value || (x.LeadId != null && converted.Contains(x.LeadId.Value))); }
        return query;
    }

    /// <summary>
    /// A row read for a record names it: one found through an attendee row or a converted lead has
    /// the record's id where its own column is empty, so the page that asked keeps it. Read only.
    /// </summary>
    public static void NameRecord<T>(IEnumerable<T> rows, RecordActivityLinks links,
        Func<T, (Guid? Lead, Guid? Contact, Guid? Account, Guid? Opportunity)> get,
        Action<T, (Guid? Lead, Guid? Contact, Guid? Account, Guid? Opportunity)> set)
    {
        foreach (var row in rows)
        {
            var v = get(row);
            set(row, (v.Lead ?? links.LeadId, v.Contact ?? links.ContactId, v.Account ?? links.AccountId, v.Opportunity ?? links.OpportunityId));
        }
    }

    /// <summary>
    /// Rows logged on a lead that was converted carry what it became where they name nothing, so a
    /// page that keeps the rows naming it (the contact's, the account's) keeps them. Read only:
    /// nothing is saved.
    /// </summary>
    public static async System.Threading.Tasks.Task FillFromConvertedLeadsAsync<T>(ApplicationDbContext context, IReadOnlyList<T> rows,
        Func<T, Guid?> leadOf, Action<T, ConvertedLead> fill, CancellationToken cancellationToken)
    {
        var leadIds = rows.Select(leadOf).Where(id => id.HasValue).Select(id => id!.Value).Distinct().ToList();
        if (leadIds.Count == 0) { return; }
        var converted = await context.Set<CRM.Models.Lead>().AsNoTracking()
            .Where(l => l.IsConverted && leadIds.Contains(l.Id))
            .Select(l => new ConvertedLead(l.Id, l.ConvertedContactId, l.AccountId, l.ConvertedOpportunityId))
            .ToListAsync(cancellationToken);
        var byId = converted.ToDictionary(l => l.Id);
        foreach (var row in rows)
        {
            if (leadOf(row) is Guid id && byId.TryGetValue(id, out var lead)) { fill(row, lead); }
        }
    }
}
