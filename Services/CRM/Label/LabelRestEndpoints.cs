using CRM.Label.Features.CreatingLabel.V1;
using CRM.Label.Features.DeletingLabel.V1;
using CRM.Label.Features.GettingAllLabel.V1;
using CRM.LabelAssignment.Features.CreatingLabelAssignment.V1;
using CRM.LabelAssignment.Features.DeletingLabelAssignment.V1;
using CRM.LabelAssignment.Features.GettingPageLabelAssignment.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Label
{
    public sealed record LabelBody(string? Name, string? Color, bool? IsActive);

    public sealed record LabelAssignmentBody(Guid LabelId, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId);

    /// <summary>Labels: <c>Labels/v1</c> POST (create), <c>/{id}</c> DELETE, <c>/all</c> POST (every label).</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Labels/v1")]
    public class LabelRestEndpoints : RestControllerBase
    {
        public LabelRestEndpoints(ILogger<LabelRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] LabelBody body, CancellationToken ct) =>
            Send(new CreateLabel(body.Name?.Trim() ?? "", string.IsNullOrWhiteSpace(body.Color) ? null : body.Color, body.IsActive ?? true), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteLabel(id), ct);

        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, CancellationToken ct) =>
            Send(new GetAllLabel(ActiveOnly: null), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }

    /// <summary>
    /// A label on a lead, contact, account or opportunity: <c>LabelAssignments/v1</c> POST (assign), <c>/{id}</c> DELETE
    /// (take it off), <c>/page</c> POST (the records' labels, by the filters LeadId / ContactId / AccountId / OpportunityId).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/LabelAssignments/v1")]
    public class LabelAssignmentRestEndpoints : RestControllerBase
    {
        public LabelAssignmentRestEndpoints(ILogger<LabelAssignmentRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] LabelAssignmentBody body, CancellationToken ct) =>
            Send(new CreateLabelAssignment(body.LabelId, body.LeadId, body.ContactId, body.AccountId, body.OpportunityId), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteLabelAssignment(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageLabelAssignments(body.Request), ct);
    }
}
