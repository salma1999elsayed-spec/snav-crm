using System.Linq.Expressions;

namespace CRM.Attachment
{
    /// <summary>An attachment as a result, read without loading the file bytes.</summary>
    public static class AttachmentProjection
    {
        public static readonly Expression<Func<CRM.Models.Attachment, AttachmentResult>> WithoutContent = a => new AttachmentResult(
            a.Id, a.FileName, a.FileUrl, a.FileSize, a.ContentType, a.Description,
            a.LeadId, a.ContactId, a.AccountId, a.OpportunityId, a.ActivityId, a.CreatedAt,
            a.CampaignId, a.CaseId, a.Content != null, a.CreatedBy);
    }
}
