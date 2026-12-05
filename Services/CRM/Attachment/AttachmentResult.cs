namespace CRM.Attachment
{
    public record AttachmentResult(Guid Id, string FileName, string FileUrl, long? FileSize, string? ContentType, string? Description,
        Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ActivityId, System.DateTime? CreatedAt,
        Guid? CampaignId = null, Guid? CaseId = null, bool HasContent = false, string? CreatedBy = null)
    {
        public static AttachmentResult From(CRM.Models.Attachment a, bool hasContent) => new(
            a.Id, a.FileName, a.FileUrl, a.FileSize, a.ContentType, a.Description,
            a.LeadId, a.ContactId, a.AccountId, a.OpportunityId, a.ActivityId, a.CreatedAt,
            a.CampaignId, a.CaseId, hasContent, a.CreatedBy);
    }

    /// <summary>A file the server keeps, to download.</summary>
    public record AttachmentContentResult(string FileName, string? ContentType, byte[] Content);

    public static class AttachmentLimits
    {
        /// <summary>gRPC refuses messages over 4 MB; a file stays well under it.</summary>
        public const int MaxContentBytes = 3 * 1024 * 1024;
    }
}
