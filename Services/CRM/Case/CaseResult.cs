// CRM/Case/CaseResult.cs
namespace CRM.Case
{
    public record CaseResult(Guid Id, string Subject, string? Description, string Priority, string Status, string? Origin,
        Guid? AccountId, Guid? ContactId, string? OwnerId, AccountRes? Account, ContactRes? Contact, System.DateTime? CreatedAt,
        DateTime? SlaDueDate, bool IsEscalated, Guid? QueueId = null, CaseQueueRes? Queue = null);
    public record CaseQueueRes(string Name);
    public record AccountRes(string? Code, string? Description, string? Name);
    public record ContactRes(string? FirstName, string? LastName, string? FullName);
}

