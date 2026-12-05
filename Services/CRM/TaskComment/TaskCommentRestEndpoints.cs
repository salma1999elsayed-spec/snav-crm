using CRM.TaskComment.Features.CreatingTaskComment.V1;
using CRM.TaskComment.Features.DeletingTaskComment.V1;
using CRM.TaskComment.Features.GettingAllTaskComment.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.TaskComment
{
    public sealed record TaskCommentBody(Guid TaskId, string? Comment);

    /// <summary>
    /// A task's comments: <c>TaskComments/v1</c> POST (add), <c>/{id}</c> DELETE, <c>/GetAll</c> and <c>/all</c> POST { taskId }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/TaskComments/v1")]
    public class TaskCommentRestEndpoints : RestControllerBase
    {
        public TaskCommentRestEndpoints(ILogger<TaskCommentRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] TaskCommentBody body, CancellationToken ct) =>
            Send(new CreateTaskComment(body.TaskId, body.Comment?.Trim() ?? ""), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteTaskComment(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] TaskCommentBody body, CancellationToken ct) =>
            Send(new GetAllTaskComment(body.TaskId), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
