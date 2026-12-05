// CRM/EmailMessage/EmailMessageResult.cs
namespace CRM.EmailMessage
{
    public record EmailMessageResult(Guid Id, string Subject, string? Body, string? FromAddress, string? ToAddress, string? CcAddress,
        string Status, DateTime? SentDateTime, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId,
        Guid? ParentTaskId = null);
}