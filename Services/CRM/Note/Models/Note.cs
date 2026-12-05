using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    /// <summary>
    /// A note on one record: a lead, contact, account, opportunity, campaign or case. Exactly one
    /// of the record ids is set. CreatedBy is the author, who alone edits or deletes it.
    /// </summary>
    public record Note : Aggregate<Guid>
    {
        public string Title { get; set; }
        public string? Body { get; set; }

        public Guid? LeadId { get; set; }
        public Guid? ContactId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? OpportunityId { get; set; }
        public Guid? CampaignId { get; set; }
        public Guid? CaseId { get; set; }

        public Note(string title, string? body, Guid? leadId, Guid? contactId, Guid? accountId, Guid? opportunityId, Guid? campaignId, Guid? caseId)
        {
            Title = title;
            Body = body;
            LeadId = leadId;
            ContactId = contactId;
            AccountId = accountId;
            OpportunityId = opportunityId;
            CampaignId = campaignId;
            CaseId = caseId;
        }
    }
}
