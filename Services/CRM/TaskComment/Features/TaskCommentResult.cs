// CRM/TaskComment/Features/TaskCommentResult.cs
namespace CRM.TaskComment.Features;

/// <summary>A comment on a task, with its author (user id) and when it was written.</summary>
public record TaskCommentResult(Guid Id, Guid TaskId, string Comment, string CreatedBy, DateTime CreatedAt)
{
    public static TaskCommentResult From(CRM.Models.TaskComment c) =>
        new(c.Id, c.TaskId ?? Guid.Empty, c.Comment ?? "", c.CreatedBy ?? "", c.CreatedAt);
}
