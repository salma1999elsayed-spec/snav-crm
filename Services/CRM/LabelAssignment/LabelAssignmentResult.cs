namespace CRM.LabelAssignment
{
    public record LabelAssignmentResult(Guid Id, Guid LabelId, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, LabelRes? Label);
    public record LabelRes(string Name, string? Color);
}