using CRM.AssignmentRule;
using CRM.AssignmentRule.Features.CreatingAssignmentRule.V1;
using CRM.AssignmentRule.Features.DeletingAssignmentRule.V1;
using CRM.AssignmentRule.Features.GettingAllAssignmentRule.V1;
using CRM.AssignmentRule.Features.UpdatingAssignmentRule.V1;
using CRM.Queue.Features.CreatingQueue.V1;
using CRM.Queue.Features.DeletingQueue.V1;
using CRM.Queue.Features.GettingAllQueue.V1;
using CRM.Queue.Features.UpdatingQueue.V1;
using CRM.QueueMember.Features.CreatingQueueMember.V1;
using CRM.QueueMember.Features.DeletingQueueMember.V1;
using CRM.QueueMember.Features.GettingAllQueueMember.V1;
using CRM.QueueMember.Features.GettingPageQueueMember.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Queue
{
    /// <summary>A queue; <c>supportedObjects</c> is the list of record types it takes ("lead", "case", "order").</summary>
    public sealed record QueueBody(Guid? Id, string? Name, string? Description, bool? IsActive, List<string>? SupportedObjects);

    /// <summary>A queue as the screens read it: its record types as a list.</summary>
    public sealed record QueueRow(Guid Id, string Name, string? Description, bool IsActive, List<string> SupportedObjects)
    {
        public static QueueRow From(QueueResult q) => new(q.Id, q.Name, q.Description, q.IsActive, Split(q.SupportedObjects));

        public static List<string> Split(string? value) =>
            (value ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();

        /// <summary>As stored: lower case, no repeats; null when empty (as the gRPC service stores it).</summary>
        public static string? Join(IEnumerable<string>? values)
        {
            var list = (values ?? Array.Empty<string>()).Select(v => v.Trim().ToLowerInvariant()).Where(v => v.Length > 0).Distinct().ToList();
            return list.Count == 0 ? null : string.Join(",", list);
        }
    }

    /// <summary>Queues: <c>Queues/v1</c> POST, PUT, <c>/{id}</c> DELETE, <c>/all</c> and <c>/GetAll</c> (filter IsActive).</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Queues/v1")]
    public class QueueRestEndpoints : RestControllerBase
    {
        public QueueRestEndpoints(ILogger<QueueRestEndpoints> logger) : base(logger) { }

        private static System.Threading.Tasks.Task<object?> Row(QueueResult q) => System.Threading.Tasks.Task.FromResult<object?>(QueueRow.From(q));

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] QueueBody body, CancellationToken ct) =>
            Send(new CreateQueue(body.Name?.Trim() ?? "", TrimOrNull(body.Description), body.IsActive ?? true)
            {
                SupportedObjects = QueueRow.Join(body.SupportedObjects),
            }, ct, Row);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] QueueBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the queue to change."))
                : Send(new UpdateQueue(id, body.Name?.Trim() ?? "", TrimOrNull(body.Description), body.IsActive ?? true)
                {
                    SupportedObjects = QueueRow.Join(body.SupportedObjects),
                }, ct, Row);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteQueue(id), ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RestFilterBody? body, CancellationToken ct) =>
            Send(new GetAllQueue(body?.Flag("IsActive")), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows.Select(QueueRow.From).ToList() }));
    }

    public sealed record QueueMemberBody(Guid? QueueId, string? UserId);

    /// <summary>A queue's members (staff users): <c>QueueMembers/v1</c> POST, <c>/{id}</c> DELETE, <c>/page</c>, <c>/GetAll</c> and <c>/all</c> { queueId }.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/QueueMembers/v1")]
    public class QueueMemberRestEndpoints : RestControllerBase
    {
        public QueueMemberRestEndpoints(ILogger<QueueMemberRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] QueueMemberBody body, CancellationToken ct) =>
            Send(new CreateQueueMember(body.QueueId ?? Guid.Empty, body.UserId?.Trim() ?? ""), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteQueueMember(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageQueueMembers(body.Request), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] QueueMemberBody? body, CancellationToken ct) =>
            Send(new GetAllQueueMember(RealId(body?.QueueId)), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }

    public sealed record AssignmentRuleBody(Guid? Id, string? Name, string? EntityType, string? FieldName, string? Operator, string? FieldValue,
        Guid? TargetQueueId, int? Priority, bool? IsActive);

    public sealed record AssignmentRuleListBody(string? EntityType, bool? ActiveOnly);

    /// <summary>An assignment rule, flat with its target queue's name.</summary>
    public sealed record AssignmentRuleRow(Guid Id, string Name, string EntityType, string FieldName, string Operator, string FieldValue,
        Guid? TargetQueueId, string? TargetQueueName, int Priority, bool IsActive)
    {
        public static AssignmentRuleRow From(AssignmentRuleResult r) => new(r.Id, r.Name, r.EntityType, r.FieldName, r.Operator, r.FieldValue,
            r.TargetQueueId, r.TargetQueue?.Name, r.Priority, r.IsActive);
    }

    /// <summary>
    /// Lead assignment rules (field equals value → queue): <c>AssignmentRules/v1</c> POST, PUT, <c>/{id}</c> DELETE,
    /// <c>/all</c> and <c>/GetAll</c> { entityType, activeOnly }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/AssignmentRules/v1")]
    public class AssignmentRuleRestEndpoints : RestControllerBase
    {
        public AssignmentRuleRestEndpoints(ILogger<AssignmentRuleRestEndpoints> logger) : base(logger) { }

        /// <summary>The saved rule as a row. A create or edit answers without its queue loaded, so the name is read then.</summary>
        private async System.Threading.Tasks.Task<object?> Row(AssignmentRuleResult r)
        {
            var row = AssignmentRuleRow.From(r);
            if (row.TargetQueueName is null && row.TargetQueueId is { } queueId)
            {
                var queues = await Mediator.Send(new GetAllQueue(null));
                row = row with { TargetQueueName = queues.FirstOrDefault(q => q.Id == queueId)?.Name };
            }
            return row;
        }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] AssignmentRuleBody body, CancellationToken ct) =>
            Send(new CreateAssignmentRule(body.Name?.Trim() ?? "", TrimOrNull(body.EntityType) ?? "Lead", body.FieldName?.Trim() ?? "",
                TrimOrNull(body.Operator) ?? "Equals", body.FieldValue?.Trim() ?? "", RealId(body.TargetQueueId), body.Priority ?? 0,
                body.IsActive ?? true), ct, Row);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] AssignmentRuleBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the rule to change."))
                : Send(new UpdateAssignmentRule(id, body.Name?.Trim() ?? "", body.FieldName?.Trim() ?? "", TrimOrNull(body.Operator) ?? "Equals",
                    body.FieldValue?.Trim() ?? "", RealId(body.TargetQueueId), body.Priority ?? 0, body.IsActive ?? true), ct, Row);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteAssignmentRule(id), ct);

        [HttpPost("all")]
        [HttpPost("GetAll")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] AssignmentRuleListBody? body, CancellationToken ct) =>
            Send(new GetAllAssignmentRule(TrimOrNull(body?.EntityType), body?.ActiveOnly), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows.Select(AssignmentRuleRow.From).ToList() }));
    }
}
