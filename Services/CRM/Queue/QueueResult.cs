namespace CRM.Queue
{
    public record QueueResult(Guid Id, string Name, string? Description, bool IsActive, string? SupportedObjects = null);
}