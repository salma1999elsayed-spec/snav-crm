// CRM/Notification/Models/Notification.cs
using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record Notification : Aggregate<Guid>
    {
        public string UserId { get; set; }
        public string Title { get; set; }
        public string? Body { get; set; }
        public string? TargetEntityName { get; set; }
        public Guid? TargetEntityId { get; set; }
        public bool IsRead { get; set; } = false;

        public Notification(string userId, string title, string? body, string? targetEntityName, Guid? targetEntityId)
        {
            UserId = userId;
            Title = title;
            Body = body;
            TargetEntityName = targetEntityName;
            TargetEntityId = targetEntityId;
        }
    }
}