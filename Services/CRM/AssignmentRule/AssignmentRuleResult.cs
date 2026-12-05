namespace CRM.AssignmentRule
{
    public record AssignmentRuleResult(Guid Id, string Name, string EntityType, string FieldName, string Operator, string FieldValue,
        Guid? TargetQueueId, int Priority, bool IsActive, QueueRes? TargetQueue);
    public record QueueRes(string Name);
}