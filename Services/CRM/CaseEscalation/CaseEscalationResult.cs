// CRM/CaseEscalation/CaseEscalationResult.cs
namespace CRM.CaseEscalation
{
    public record CaseEscalationResult(Guid Id, Guid CaseId, string? EscalatedFrom, string? EscalatedTo, string? Reason, DateTime EscalatedAt);
}