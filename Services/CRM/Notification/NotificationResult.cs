// CRM/Notification/NotificationResult.cs
namespace CRM.Notification
{
    public record NotificationResult(Guid Id, string UserId, string Title, string? Body, string? TargetEntityName, Guid? TargetEntityId, bool IsRead, System.DateTime? CreatedAt);
}