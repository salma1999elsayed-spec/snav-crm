namespace CRM.Note
{
    public record NoteResult(Guid Id, string Title, string? Body,
        Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? CampaignId, Guid? CaseId,
        string CreatedBy, DateTime CreatedAt, DateTime? LastModified)
    {
        public static NoteResult From(CRM.Models.Note n) => new(n.Id, n.Title, n.Body,
            n.LeadId, n.ContactId, n.AccountId, n.OpportunityId, n.CampaignId, n.CaseId,
            n.CreatedBy ?? "", n.CreatedAt, n.LastModified);
    }

    /// <summary>The one record a note or a list of notes belongs to.</summary>
    public record NoteRecord(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? CampaignId, Guid? CaseId)
    {
        public int Count => new[] { LeadId, ContactId, AccountId, OpportunityId, CampaignId, CaseId }.Count(x => x.HasValue);
    }
}
